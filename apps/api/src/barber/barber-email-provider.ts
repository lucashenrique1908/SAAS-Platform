import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

import type {
  NotificationDelivery,
  NotificationEmail,
  NotificationProvider,
} from '../notifications/notification-delivery.js';

export type BarberEmail = NotificationEmail;
export type BarberDelivery = NotificationDelivery;

export abstract class BarberEmailProvider implements NotificationProvider<BarberEmail> {
  abstract send(
    email: BarberEmail,
    idempotencyKey: string,
  ): Promise<BarberDelivery>;
}

@Injectable()
export class ResendBarberEmailProvider extends BarberEmailProvider {
  constructor(private readonly config: ConfigService) {
    super();
  }

  async send(
    email: BarberEmail,
    idempotencyKey: string,
  ): Promise<BarberDelivery> {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    if (
      process.env.NODE_ENV === 'test' ||
      this.config.get('BARBER_EMAIL_ENABLED') !== 'true' ||
      !apiKey
    ) {
      return { reason: 'DELIVERY_DISABLED', retryable: false };
    }
    const result = await new Resend(apiKey).emails.send(
      {
        ...email,
        from: this.config.getOrThrow<string>('EMAIL_FROM'),
      },
      { idempotencyKey, signal: AbortSignal.timeout(10000) },
    );
    if (result.data) return { providerId: result.data.id };
    const status = result.error?.statusCode ?? 0;
    const retryAfter = result.headers?.['retry-after'];
    const seconds = retryAfter
      ? /^\d+$/.test(retryAfter)
        ? Number(retryAfter)
        : Math.ceil((Date.parse(retryAfter) - Date.now()) / 1000)
      : 0;
    return {
      reason: status === 429 ? 'PROVIDER_RATE_LIMIT' : 'PROVIDER_ERROR',
      retryable: !status || status === 429 || status >= 500,
      retryAfterSeconds: Number.isFinite(seconds) ? Math.max(0, seconds) : 0,
    };
  }
}
