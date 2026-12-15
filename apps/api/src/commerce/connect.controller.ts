import {
  BadRequestException,
  Body,
  Param,
  ParseUUIDPipe,
  NotFoundException,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import { IsIn, IsInt, Min, Max, IsOptional } from 'class-validator';
import { distributionCheckout, settleDistribution } from './distribution.js';
import { Throttle } from '@nestjs/throttler';
import { DataSource, type EntityManager } from 'typeorm';
import Stripe from 'stripe';
import { Public } from '../auth/decorators/public.decorator.js';
import { RequireOrganizationRoles } from '../auth/decorators/authorization.decorator.js';
import { OrganizationAccessGuard } from '../auth/guards/organization-access.guard.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { isCommercialDemo } from './demo-billing.js';
import {
  openCheckout,
  reserveOrder,
  reconcileOrder,
} from './connect-orders.js';

import { recover } from './recovery.js';
function sandbox() {
  const key = process.env.STRIPE_CONNECT_TEST_KEY;
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.NODE_ENV === 'production' ||
    isCommercialDemo() ||
    !key?.startsWith('sk_test_')
  )
    throw new ServiceUnavailableException('Connect sandbox unavailable');
  return new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 });
}
async function syncAccount(manager: EntityManager, stripe: Stripe, id: string) {
  const current = await stripe.accounts.retrieve(id);
  if (current.id !== id) throw new ServiceUnavailableException();
  await manager.query(
    `UPDATE connect_accounts SET charges=$2,payouts=$3,transfers=$4,pending=$5,updated_at=now() WHERE account_id=$1`,
    [
      id,
      current.charges_enabled,
      current.payouts_enabled,
      current.capabilities?.transfers === 'active',
      current.requirements?.currently_due ?? [],
    ],
  );
}
class DistributionInput {
  @IsIn(['split', 'individual']) model!: 'split' | 'individual';
  @IsOptional() @IsInt() @Min(1) @Max(10000000) professionalCents?: number;
}
@Controller('organizations/:slug/connect')
@UseGuards(OrganizationAccessGuard)
@RequireOrganizationRoles('owner')
@Throttle({ default: { limit: 6, ttl: 60000 } })
export class ConnectController {
  constructor(private readonly data: DataSource) {}
  @Get('orders')
  @Header('Cache-Control', 'private, no-store')
  orders(@Req() req: AuthenticatedRequest) {
    return this.data.query(
      'SELECT id,appointment_id,model,professional_cents,fee_due,reconciliation,gross,commission,status,refunded,disputed,processor_fee,updated_at FROM connect_orders WHERE organization_id=$1 ORDER BY updated_at DESC LIMIT 100',
      [req.organization!.id],
    );
  }
  @Get('orders/:id/movements')
  @Header('Cache-Control', 'private, no-store')
  movements(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.data.query(
      'SELECT m.kind,m.amount,m.created_at FROM connect_movements m JOIN connect_orders o ON o.id=m.order_id WHERE o.organization_id=$1 AND o.id=$2 ORDER BY m.id DESC LIMIT 100',
      [req.organization!.id, id],
    );
  }
  @Post('distribution/:appointment')
  @Header('Cache-Control', 'private, no-store')
  distribute(
    @Req() req: AuthenticatedRequest,
    @Param('appointment', ParseUUIDPipe) appointment: string,
    @Body() dto: DistributionInput,
  ) {
    const org = req.organization!;
    const url = new URL(
      '/workspace/' + encodeURIComponent(org.slug) + '/settings',
      process.env.FRONTEND_BASE_URL,
    );
    if (url.protocol !== 'https:' && url.hostname !== 'localhost')
      throw new BadRequestException();
    return distributionCheckout(
      this.data,
      sandbox(),
      org.id,
      appointment,
      dto.model,
      dto.professionalCents,
      url.href,
    );
  }
  @Post('checkout/:appointment')
  @Header('Cache-Control', 'private, no-store')
  async checkout(
    @Req() req: AuthenticatedRequest,
    @Param('appointment', ParseUUIDPipe) appointment: string,
  ) {
    const stripe = sandbox();
    const org = req.organization!;
    const url = new URL(
      '/workspace/' + encodeURIComponent(org.slug) + '/settings',
      process.env.FRONTEND_BASE_URL,
    );
    if (url.protocol !== 'https:' && url.hostname !== 'localhost')
      throw new BadRequestException();
    return openCheckout(
      this.data,
      stripe,
      await reserveOrder(this.data, org.id, appointment),
      url.href,
    );
  }
  @Post('orders/:id/reconcile')
  async reconcile(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const stripe = sandbox();
    const recovery = await recover(this.data, stripe, id, req.organization!.id);
    if (recovery) return recovery;
    const separate = await this.data.query<unknown[]>(
      "SELECT 1 FROM connect_orders WHERE id=$1 AND organization_id=$2 AND model<>'central'",
      [id, req.organization!.id],
    );
    if (separate.length)
      return settleDistribution(this.data, stripe, id, req.organization!.id);
    return this.data.transaction(async (m) => {
      const [row] = await m.query<{ session_id: string; account_id: string }[]>(
        'SELECT session_id,account_id FROM connect_orders WHERE organization_id=$1 AND id=$2 AND session_id IS NOT NULL',
        [req.organization!.id, id],
      );
      if (!row) throw new NotFoundException();
      return {
        reconciled: await reconcileOrder(
          m,
          stripe,
          row.account_id,
          row.session_id,
        ),
      };
    });
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async status(@Req() req: AuthenticatedRequest) {
    const [row] = await this.data.query<
      { charges: boolean; payouts: boolean; pending: string[] }[]
    >(
      'SELECT charges,payouts,transfers,pending,updated_at FROM connect_accounts WHERE organization_id=$1',
      [req.organization!.id],
    );
    return { linked: Boolean(row), ...row };
  }
  @Post('onboarding')
  @Header('Cache-Control', 'private, no-store')
  async onboarding(@Req() req: AuthenticatedRequest) {
    const stripe = sandbox();
    const org = req.organization!;
    const target = new URL(
      '/workspace/' + encodeURIComponent(org.slug) + '/settings',
      process.env.FRONTEND_BASE_URL,
    );
    if (target.protocol !== 'https:' && target.hostname !== 'localhost')
      throw new ServiceUnavailableException();
    const account = await this.data.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        'connect-' + org.id,
      ]);
      const [row] = await manager.query<{ account_id: string }[]>(
        'SELECT account_id FROM connect_accounts WHERE organization_id=$1',
        [org.id],
      );
      if (row) return row.account_id;
      const created = await stripe.accounts.create(
        { type: 'standard' },
        { idempotencyKey: 'connect-' + org.id },
      );
      await manager.query(
        'INSERT INTO connect_accounts(organization_id,account_id) VALUES($1,$2)',
        [org.id, created.id],
      );
      return created.id;
    });
    const link = await stripe.accountLinks.create({
      account,
      type: 'account_onboarding',
      refresh_url: target.href,
      return_url: target.href,
    });
    return { url: link.url };
  }
  @Post('sync')
  async sync(@Req() req: AuthenticatedRequest) {
    const stripe = sandbox();
    await this.data.transaction(async (manager) => {
      const [row] = await manager.query<{ account_id: string }[]>(
        'SELECT account_id FROM connect_accounts WHERE organization_id=$1 FOR UPDATE',
        [req.organization!.id],
      );
      if (!row) throw new BadRequestException();
      await syncAccount(manager, stripe, row.account_id);
    });
    return this.status(req);
  }
}
@Controller('organizations/:slug/connect/professionals')
@UseGuards(OrganizationAccessGuard)
@Throttle({ default: { limit: 4, ttl: 60000 } })
export class ProfessionalConnectController {
  constructor(private readonly data: DataSource) {}
  @Post(':id/onboarding')
  @Header('Cache-Control', 'private, no-store')
  async onboard(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const stripe = sandbox(),
      org = req.organization!,
      user = req.authUser!.id;
    const url = new URL(
      '/workspace/' + encodeURIComponent(org.slug) + '/settings',
      process.env.FRONTEND_BASE_URL,
    );
    if (url.protocol !== 'https:' && url.hostname !== 'localhost')
      throw new BadRequestException();
    const account = await this.data.transaction(async (m) => {
      const [row] = await m.query<
        { account_id: string | null; user_id: string | null }[]
      >(
        `SELECT b.account_id,b.user_id FROM barber_professionals p
 JOIN organization_modules mo ON mo.organization_id=p.organization_id AND mo.key='barber' AND mo.enabled
 LEFT JOIN connect_professional_accounts b ON b.organization_id=p.organization_id AND b.professional_id=p.id
 WHERE p.organization_id=$1 AND p.id=$2 AND p.user_id=$3 AND p.is_active FOR UPDATE OF p`,
        [org.id, id, user],
      );
      if (!row || (row.user_id && row.user_id !== user))
        throw new NotFoundException();
      if (row.account_id) return row.account_id;
      const created = await stripe.accounts.create(
        { type: 'standard', country: 'PT' },
        { idempotencyKey: 'professional-' + org.id + '-' + id + '-' + user },
      );
      await m.query(
        'INSERT INTO connect_professional_accounts(organization_id,professional_id,user_id,account_id) VALUES($1,$2,$3,$4)',
        [org.id, id, user, created.id],
      );
      return created.id;
    });
    const link = await stripe.accountLinks.create({
      account,
      type: 'account_onboarding',
      refresh_url: url.href,
      return_url: url.href,
    });
    return { url: link.url };
  }
}
@Controller('commerce/connect')
export class ConnectEventsController {
  constructor(private readonly data: DataSource) {}
  @Public()
  @SignedWebhook()
  @Post('webhook')
  @HttpCode(200)
  async receive(
    @Req() req: RawBodyRequest<AuthenticatedRequest>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const stripe = sandbox();
    if (!signature || !req.rawBody) throw new BadRequestException();
    let event: Stripe.Event | undefined;
    for (const [secret, connected] of [
      [process.env.STRIPE_CONNECT_TEST_WEBHOOK_SECRET, true],
      [process.env.STRIPE_PLATFORM_TEST_WEBHOOK_SECRET, false],
    ] as const) {
      if (!secret) continue;
      try {
        const candidate = stripe.webhooks.constructEvent(
          req.rawBody,
          signature,
          secret,
        );
        if (Boolean(candidate.account) === connected) {
          event = candidate;
          break;
        }
      } catch {
        continue;
      }
    }
    if (!event) throw new BadRequestException('Invalid signature');
    if (event.livemode) throw new BadRequestException();
    const account = event.account;
    if (!account) {
      const object = event.data.object;
      const ref = object.object === 'checkout.session' ? object.id : null;
      const linked =
        object.object === 'payment_intent'
          ? object.id
          : object.object === 'charge' ||
              object.object === 'dispute' ||
              object.object === 'refund'
            ? object.payment_intent
            : null;
      const intent = typeof linked === 'string' ? linked : linked?.id;
      const group = object.object === 'transfer' ? object.transfer_group : null;
      const [row] = await this.data.query<{ id: string }[]>(
        "SELECT id FROM connect_orders WHERE model<>'central' AND (session_id=$1 OR intent_id=$2 OR id::text=$3)",
        [ref, intent ?? null, group],
      );
      if (row)
        await settleDistribution(this.data, stripe, row.id, undefined, event);
    }
    if (account) {
      const object = event.data.object;
      if (object.object === 'checkout.session') {
        await this.data.transaction((m) =>
          reconcileOrder(m, stripe, account, object.id, event),
        );
      } else if (
        object.object === 'charge' ||
        object.object === 'dispute' ||
        object.object === 'payment_intent' ||
        object.object === 'refund'
      ) {
        const intent =
          object.object === 'payment_intent'
            ? object.id
            : object.payment_intent;
        const ref = typeof intent === 'string' ? intent : intent?.id;
        if (ref)
          await this.data.transaction(async (m) => {
            const [row] = await m.query<{ session_id: string }[]>(
              'SELECT session_id FROM connect_orders WHERE account_id=$1 AND intent_id=$2',
              [account, ref],
            );
            if (row)
              await reconcileOrder(m, stripe, account, row.session_id, event);
          });
      }
    }
    if (
      event.type === 'account.updated' &&
      event.account &&
      event.account === event.data.object.id
    ) {
      const id = event.account;
      await this.data.transaction(async (manager) => {
        const rows = await manager.query<unknown[]>(
          'SELECT 1 FROM connect_accounts WHERE account_id=$1 FOR UPDATE',
          [id],
        );
        if (!rows.length) return;
        const inserted = await manager.query<unknown[]>(
          'INSERT INTO connect_events(id,account_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',
          [event.id, id],
        );
        if (inserted.length) await syncAccount(manager, stripe, id);
      });
    }
    return { received: true };
  }
}
