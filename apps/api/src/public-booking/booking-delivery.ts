import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { callbackUrl } from '../notifications/receipts.js';
import { drain, enqueue } from '../notifications/verification-retry.js';
import { Resend } from 'resend';
import { DataSource } from 'typeorm';
import { consume } from '../auth/guards/shared-limits.guard.js';
import {
  PublicBookingVerificationProvider,
  type VerificationChannel,
} from './public-booking-identity.service.js';

const phone = /^\+[1-9]\d{7,14}$/;
export function verificationForm(
  destination: string,
  sender: string,
  code: string,
  template?: string,
) {
  if (!phone.test(destination) || !phone.test(sender) || !/^\d{6}$/.test(code))
    throw new ServiceUnavailableException();
  if (template !== undefined) {
    if (!/^HX[a-fA-F0-9]{32}$/.test(template))
      throw new ServiceUnavailableException();
    return new URLSearchParams({
      To: 'whatsapp:' + destination,
      From: 'whatsapp:' + sender,
      ContentSid: template,
      ContentVariables: JSON.stringify({ '1': code }),
    });
  }
  return new URLSearchParams({
    To: destination,
    From: sender,
    Body:
      'Código de confirmação: ' +
      code +
      '. Válido por 5 minutos. Não partilhe.',
  });
}
@Injectable()
export class BookingDelivery extends PublicBookingVerificationProvider {
  constructor(private readonly data: DataSource) {
    super();
  }
  get available() {
    const env = process.env;
    return (
      ['production', 'staging'].includes(env.NODE_ENV ?? '') &&
      env.BOOKING_DELIVERY_ENABLED === 'true' &&
      Boolean(
        env.RESEND_API_KEY &&
        env.EMAIL_FROM &&
        env.TWILIO_AUTH_TOKEN &&
        /^AC[a-fA-F0-9]{32}$/.test(env.TWILIO_ACCOUNT_SID ?? ''),
      )
    );
  }
  private async email(to: string, text: string, organization?: string) {
    if (!this.available) throw new ServiceUnavailableException();
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send(
      {
        from: process.env.EMAIL_FROM!,
        to,
        subject: 'Confirmação da reserva',
        text,
      },
      { signal: AbortSignal.timeout(10000) },
    );
    if (!result.data?.id) throw new ServiceUnavailableException();
    await this.data.query(
      "INSERT INTO provider_dispatch(provider,reference,organization_id,channel) VALUES('resend',$1,$2,'email') ON CONFLICT DO NOTHING",
      [result.data.id, organization ?? null],
    );
  }
  async sendRecoveryLink(destination: string, link: string) {
    const url = new URL(link);
    if (
      url.protocol !== 'https:' ||
      url.origin !== new URL(process.env.FRONTEND_BASE_URL!).origin
    )
      throw new ServiceUnavailableException();
    await this.email(
      destination,
      'Para consultar a sua reserva, use a ligação privada: ' + url.href,
    );
  }
  async send(
    channel: VerificationChannel,
    destination: string,
    code: string,
    delivery: 'sms' | 'whatsapp' = 'sms',
    organization?: string,
    flowHash?: string,
    requiredSender?: string,
  ) {
    if (!this.available || !organization)
      throw new ServiceUnavailableException();
    if (channel === 'email')
      return this.email(
        destination,
        'Código de confirmação: ' +
          code +
          '. Válido por 5 minutos. Não partilhe.',
        organization,
      );
    const [pref] = await this.data.query<{ sender: string }[]>(
      'SELECT sender FROM channel_preferences WHERE organization_id=$1 AND channel=$2 AND enabled',
      [organization, delivery],
    );
    if (!pref) throw new ServiceUnavailableException();
    const wa = delivery === 'whatsapp';
    const env = process.env;
    const sender = wa
      ? pref.sender === 'company'
        ? env[
            'TWILIO_WHATSAPP_FROM_' +
              organization.replaceAll('-', '').toUpperCase()
          ]
        : env.TWILIO_WHATSAPP_FROM
      : env.TWILIO_SMS_FROM;
    const body = verificationForm(
      destination,
      sender ?? '',
      code,
      wa ? (env.TWILIO_WHATSAPP_OTP_TEMPLATE ?? '') : undefined,
    );
    if (requiredSender && requiredSender !== sender)
      throw new ServiceUnavailableException();
    const sid = env.TWILIO_ACCOUNT_SID!;
    body.set('StatusCallback', callbackUrl());
    const basic = Buffer.from(sid + ':' + env.TWILIO_AUTH_TOKEN).toString(
      'base64',
    );
    await consume(this.data.manager, 'verification', 'phone:' + destination);
    const response = await fetch(
      'https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json',
      {
        method: 'POST',
        headers: { Authorization: 'Basic ' + basic },
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok) throw new ServiceUnavailableException();
    const accepted = (await response.json()) as {
      sid?: string;
      status?: string;
    };
    if (
      !accepted.sid ||
      ['failed', 'undelivered'].includes(accepted.status ?? '')
    )
      throw new ServiceUnavailableException();
    const reference = accepted.sid;
    await this.data.transaction(async (m) => {
      await m.query(
        "INSERT INTO provider_dispatch(provider,reference,organization_id,channel) VALUES('twilio',$1,$2,$3) ON CONFLICT DO NOTHING",
        [reference, organization, delivery],
      );
      if (flowHash && sender)
        await enqueue(
          m,
          {
            reference,
            organization_id: organization,
            flow_hash: flowHash,
            channel: delivery,
            sender: pref.sender,
          },
          { destination, code, from: sender },
        );
    });
  }
  private retryTimer?: NodeJS.Timeout;
  private running = false;
  onApplicationBootstrap() {
    if (!this.available) return;
    this.retryTimer = setInterval(() => {
      if (this.running || !this.available) return;
      this.running = true;
      void drain(this.data, (j, c) =>
        this.send(
          'phone',
          c.destination,
          c.code,
          j.channel,
          j.organization_id,
          undefined,
          c.from,
        ),
      )
        .catch(() => console.warn('Verification retry queue unavailable'))
        .finally(() => {
          this.running = false;
        });
    }, 5000);
    this.retryTimer.unref();
  }
  onApplicationShutdown() {
    clearInterval(this.retryTimer);
  }
}
