import {
  Controller,
  HttpCode,
  Post,
  Req,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Resend } from 'resend';
import { DataSource } from 'typeorm';
import { Public } from '../auth/decorators/public.decorator.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';
import {
  applyBarberProviderEvent,
  lockBarberProviderEvent,
} from './barber-webhook-inbox.js';

@Controller('barber/webhooks/resend')
export class BarberNotificationWebhookController {
  constructor(
    private readonly config: ConfigService,
    private readonly data: DataSource,
  ) {}

  @Post()
  @HttpCode(204)
  @Public()
  @SignedWebhook()
  async receive(@Req() req: RawBodyRequest<Request>) {
    const secret = this.config.get<string>('BARBER_RESEND_WEBHOOK_SECRET');
    if (!secret || !req.rawBody)
      throw new UnauthorizedException('Webhook verification unavailable.');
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
      throw new UnauthorizedException('Invalid webhook signature.');
    }
    if (
      event.type !== 'email.delivered' &&
      event.type !== 'email.bounced' &&
      event.type !== 'email.failed' &&
      event.type !== 'email.complained'
    )
      return;
    const providerId = event.data?.email_id;
    if (
      typeof providerId !== 'string' ||
      !providerId ||
      providerId.length > 255
    )
      return;
    await this.data.transaction(async (manager) => {
      await lockBarberProviderEvent(manager, providerId);
      await manager.query(
        `INSERT INTO barber_webhook_inbox (provider_id, event_type) VALUES ($1, $2)
         ON CONFLICT (provider_id) DO UPDATE SET event_type = EXCLUDED.event_type
         WHERE EXCLUDED.event_type = 'email.delivered'`,
        [providerId, event.type],
      );
      await applyBarberProviderEvent(manager, providerId);
    });
  }
}
