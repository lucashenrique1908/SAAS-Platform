import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Post,
  Req,
  HttpCode,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import type { Request } from 'express';
import { Resend } from 'resend';
import { DataSource } from 'typeorm';
import { Public } from '../auth/decorators/public.decorator.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';

export function failureKind(state: string, code?: unknown) {
  if (state === 'delivery_delayed') return 'provider_retry';
  if (
    ['failed', 'undelivered'].includes(state) &&
    ['30001', '30003'].includes(String(code))
  )
    return 'temporary';
  if (
    ['bounced', 'complained', 'canceled', 'suppressed'].includes(state) ||
    ['30004', '30005', '30006', '21610'].includes(String(code))
  )
    return 'permanent';
  return 'unknown';
}
export const ranks: Record<string, number> = {
  suppressed: 6,
  accepted: 1,
  queued: 2,
  sending: 3,
  sent: 4,
  delivery_delayed: 5,
  failed: 6,
  undelivered: 6,
  bounced: 6,
  canceled: 6,
  delivered: 7,
  read: 8,
  complained: 9,
};
export function callbackUrl() {
  const url = new URL(process.env.TWILIO_STATUS_CALLBACK_URL ?? '');
  if (
    url.protocol !== 'https:' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    url.pathname !== '/communication/twilio'
  )
    throw new UnauthorizedException();
  return url.href;
}
export function authentic(
  body: Record<string, unknown>,
  url: string,
  signature: string,
  key: string,
) {
  if (
    !key ||
    !signature ||
    Object.values(body).some((v) => typeof v !== 'string')
  )
    return false;
  const input =
    url +
    Object.keys(body)
      .sort()
      .map((k) => k + String(body[k]))
      .join('');
  const expected = Buffer.from(
    createHmac('sha1', key).update(input).digest('base64'),
  );
  const provided = Buffer.from(signature);
  return (
    provided.length === expected.length && timingSafeEqual(expected, provided)
  );
}
export async function receipt(
  data: DataSource,
  provider: 'twilio' | 'resend',
  id: string,
  state: string,
) {
  if (!id || id.length > 255 || !Object.hasOwn(ranks, state)) return;
  await data.query(
    'INSERT INTO provider_receipt(provider,reference,state,rank) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
    [provider, id, state, ranks[state]],
  );
}
@Controller('communication')
export class ReceiptController {
  constructor(private readonly data: DataSource) {}
  @Public()
  @SignedWebhook()
  @HttpCode(204)
  @Post('twilio')
  async twilio(@Req() req: Request) {
    const body = req.body as Record<string, unknown>;
    if (
      !req.is('application/x-www-form-urlencoded') ||
      !body ||
      body.AccountSid !== process.env.TWILIO_ACCOUNT_SID ||
      !authentic(
        body,
        callbackUrl(),
        req.get('x-twilio-signature') ?? '',
        process.env.TWILIO_AUTH_TOKEN ?? '',
      )
    )
      throw new UnauthorizedException();
    if (
      typeof body.MessageSid !== 'string' ||
      !/^SM[a-fA-F0-9]{32}$/.test(body.MessageSid) ||
      typeof body.MessageStatus !== 'string'
    )
      throw new UnauthorizedException();
    const id = body.MessageSid,
      state = body.MessageStatus;
    if (!Object.hasOwn(ranks, state)) return;
    await this.data.transaction(async (m) => {
      await m.query(
        "INSERT INTO provider_receipt(provider,reference,state,rank) VALUES('twilio',$1,$2,$3) ON CONFLICT DO NOTHING",
        [id, state, ranks[state]],
      );
      if (ranks[state] >= 6)
        await m.query(
          "INSERT INTO provider_receipt(provider,reference,state,rank) VALUES('twilio',$1,$2,0) ON CONFLICT DO NOTHING",
          [
            id,
            failureKind(state, body.ErrorCode) === 'temporary'
              ? 'retry_temporary'
              : 'retry_blocked',
          ],
        );
    });
  }
  @Public()
  @SignedWebhook()
  @HttpCode(204)
  @Post('resend')
  async resend(@Req() req: RawBodyRequest<Request>) {
    const secret = process.env.COMMUNICATION_RESEND_WEBHOOK_SECRET;
    if (!secret || !req.rawBody) throw new UnauthorizedException();
    let event;
    try {
      event = new Resend('webhook-verification').webhooks.verify({
        payload: req.rawBody.toString('utf8'),
        headers: {
          id: req.get('svix-id') ?? '',
          timestamp: req.get('svix-timestamp') ?? '',
          signature: req.get('svix-signature') ?? '',
        },
        webhookSecret: secret,
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (
      event.type.startsWith('email.') &&
      'email_id' in event.data &&
      typeof event.data.email_id === 'string'
    )
      await receipt(
        this.data,
        'resend',
        event.data.email_id,
        event.type.slice(6),
      );
  }
}
