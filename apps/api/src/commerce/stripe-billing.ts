import { isCommercialDemo } from './demo-billing.js';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
  ServiceUnavailableException,
  type RawBodyRequest,
} from '@nestjs/common';
import { IsIn } from 'class-validator';
import Stripe from 'stripe';
import { DataSource, type EntityManager } from 'typeorm';
import { Public } from '../auth/decorators/public.decorator.js';
import { SignedWebhook } from '../auth/guards/csrf.guard.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';

export type Period = 'month' | 'year';
type BillingAccount = {
  customerId: string;
  subscriptionId: string | null;
  checkoutSessionId: string | null;
  status: string;
};
const accountQuery = `SELECT customer_id AS "customerId",subscription_id AS "subscriptionId",
  checkout_session_id AS "checkoutSessionId",status FROM commercial_stripe_accounts WHERE user_id=$1`;

class CheckoutInput {
  @IsIn(['month', 'year'])
  period!: Period;
}

export function stripeConfig() {
  const {
    STRIPE_TEST_SECRET_KEY: secret,
    STRIPE_TEST_WEBHOOK_SECRET: webhook,
    STRIPE_PREMIUM_MONTH_PRICE: month,
    STRIPE_PREMIUM_YEAR_PRICE: year,
  } = process.env;
  if (
    !secret?.startsWith('sk_test_') ||
    !webhook?.startsWith('whsec_') ||
    !month?.startsWith('price_') ||
    !year?.startsWith('price_') ||
    month === year
  )
    return null;
  return { secret, webhook, prices: { month, year } };
}

export function requireStripe() {
  const config = stripeConfig();
  if (!config || isCommercialDemo())
    throw new ServiceUnavailableException(
      'Stripe Test Mode is not configured.',
    );
  return {
    ...config,
    stripe: new Stripe(config.secret, { timeout: 8000, maxNetworkRetries: 1 }),
  };
}

const frontendSubscription = () =>
  new URL(
    '/subscription',
    process.env.FRONTEND_BASE_URL ?? 'http://localhost:3000',
  ).href;
const dead = new Set(['free', 'canceled', 'incomplete_expired']);

@Controller('commerce/billing')
export class StripeBillingController {
  constructor(private readonly data: DataSource) {}

  @Get()
  async status(@Req() req: AuthenticatedRequest) {
    if (isCommercialDemo()) {
      const [account] = await this.data.query(
        `SELECT scenario,status,period AS interval,renews_until AS "renewsUntil",
          grace_since+interval '72 hours' AS "graceUntil",cancel_scheduled AS "cancelScheduled"
         FROM commercial_demo_billing WHERE user_id=$1`,
        [req.authUser!.id],
      );
      return { configured: false, simulation: true, account: account ?? null };
    }
    const [account] = await this.data.query(
      `
      SELECT status,interval,renews_until AS "renewsUntil",
        grace_since+interval '72 hours' AS "graceUntil",cancel_scheduled AS "cancelScheduled"
      FROM commercial_stripe_accounts WHERE user_id=$1
    `,
      [req.authUser!.id],
    );
    return { configured: Boolean(stripeConfig()), account: account ?? null };
  }

  @Post('cancel-at-period-end')
  async cancelAtPeriodEnd(@Req() req: AuthenticatedRequest) {
    const { stripe } = requireStripe();
    return this.data.transaction(async (manager) => {
      const [account] = await manager.query<BillingAccount[]>(
        accountQuery + ' FOR UPDATE',
        [req.authUser!.id],
      );
      if (!account?.subscriptionId) throw new ConflictException();
      const current = await stripe.subscriptions.retrieve(
        account.subscriptionId,
      );
      if (
        current.livemode ||
        externalCustomerId(current.customer) !== account.customerId ||
        !['active', 'trialing', 'past_due'].includes(current.status)
      )
        throw new ConflictException();
      if (!current.cancel_at_period_end)
        await stripe.subscriptions.update(
          current.id,
          { cancel_at_period_end: true },
          {
            idempotencyKey:
              'cancel-end-' +
              current.id +
              '-' +
              current.items.data[0]?.current_period_end,
          },
        );
      return { awaitingWebhook: true };
    });
  }

  @Post('change-period')
  async changePeriod(
    @Req() req: AuthenticatedRequest,
    @Body() input: CheckoutInput,
  ) {
    const { stripe, prices } = requireStripe();
    return this.data.transaction(async (manager) => {
      const [account] = await manager.query<BillingAccount[]>(
        accountQuery + ' FOR UPDATE',
        [req.authUser!.id],
      );
      if (!account?.subscriptionId || account.status !== 'active')
        throw new ConflictException('Active subscription required.');
      const sub = await stripe.subscriptions.retrieve(account.subscriptionId);
      const item = sub.items.data[0];
      if (
        sub.livemode ||
        sub.status !== 'active' ||
        externalCustomerId(sub.customer) !== account.customerId ||
        sub.cancel_at_period_end ||
        sub.pending_update ||
        sub.items.data.length !== 1 ||
        !item ||
        item.quantity !== 1
      )
        throw new ConflictException();
      const [version] = await manager.query<
        { amount_cents: number; stripe_price_id: string | null }[]
      >(
        "SELECT v.amount_cents,v.stripe_price_id FROM commercial_price_versions v JOIN commercial_plans p ON p.code=v.plan_code WHERE p.enabled AND p.is_public AND v.plan_code='premium' AND v.period=$1 ORDER BY v.id DESC LIMIT 1",
        [input.period],
      );
      if (!version || item.price.recurring?.interval === input.period)
        throw new ConflictException();
      const price = await stripe.prices.retrieve(
        version.stripe_price_id ?? prices[input.period],
      );
      if (
        price.livemode ||
        !price.active ||
        price.currency !== 'eur' ||
        price.unit_amount !== version.amount_cents ||
        price.recurring?.interval !== input.period ||
        price.recurring.interval_count !== 1
      )
        throw new ServiceUnavailableException();
      await stripe.subscriptions.update(
        sub.id,
        {
          items: [{ id: item.id, price: price.id, quantity: 1 }],
          proration_behavior: 'always_invoice',
          payment_behavior: 'pending_if_incomplete',
        },
        {
          idempotencyKey: [
            'period',
            sub.id,
            item.current_period_start,
            item.price.id,
            price.id,
          ].join('-'),
        },
      );
      return { awaitingWebhook: true };
    });
  }
  @Post('checkout')
  async checkout(
    @Req() req: AuthenticatedRequest,
    @Body() input: CheckoutInput,
  ) {
    const { stripe, prices } = requireStripe();
    const user = req.authUser!;
    if (!user.emailVerifiedAt)
      throw new BadRequestException('Verify your email first.');
    const [plan] = await this.data.query<
      { amount_cents: number; stripe_price_id: string | null }[]
    >(
      `SELECT v.amount_cents,v.stripe_price_id FROM commercial_price_versions v
       JOIN commercial_plans p ON p.code=v.plan_code AND p.enabled
       WHERE v.plan_code='premium' AND v.period=$1 ORDER BY v.id DESC LIMIT 1`,
      [input.period],
    );
    const value = plan?.amount_cents;
    const price = await stripe.prices.retrieve(
      plan?.stripe_price_id ?? prices[input.period],
    );
    if (
      !price.active ||
      price.livemode ||
      price.currency !== 'eur' ||
      price.recurring?.interval !== input.period ||
      price.recurring.interval_count !== 1 ||
      value == null ||
      price.unit_amount !== value
    )
      throw new ServiceUnavailableException('Checkout price is unavailable.');

    return this.data.transaction(async (manager) => {
      await manager.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [
        user.id,
      ]);
      const [account] = await manager.query<BillingAccount[]>(
        accountQuery + ' FOR UPDATE',
        [user.id],
      );
      if (account && !dead.has(account.status))
        throw new ConflictException(
          'Manage this subscription in the billing portal.',
        );
      if (account?.checkoutSessionId) {
        const previous = await stripe.checkout.sessions.retrieve(
          account.checkoutSessionId,
        );
        if (previous.status === 'complete' && !account.subscriptionId)
          throw new ConflictException(
            'The completed checkout is awaiting confirmation.',
          );
        if (previous.status === 'open') {
          if (previous.metadata?.priceId === price.id && previous.url)
            return { url: previous.url };
          await stripe.checkout.sessions.expire(previous.id);
        }
      }
      const customerId =
        account?.customerId ??
        (
          await stripe.customers.create(
            {
              email: user.email,
              metadata: { accountId: user.id },
            },
            { idempotencyKey: 'saas-customer-' + user.id },
          )
        ).id;
      await manager.query(
        `
        INSERT INTO commercial_stripe_accounts(user_id,customer_id) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING
      `,
        [user.id, customerId],
      );
      const session = await stripe.checkout.sessions.create(
        {
          mode: 'subscription',
          customer: customerId,
          line_items: [{ price: price.id, quantity: 1 }],
          metadata: { period: input.period, priceId: price.id },
          success_url: frontendSubscription(),
          cancel_url: frontendSubscription(),
        },
        {
          idempotencyKey:
            'saas-checkout-' +
            user.id +
            '-' +
            price.id +
            '-' +
            (account?.checkoutSessionId ?? 'first'),
        },
      );
      if (!session.url)
        throw new ServiceUnavailableException('Checkout URL unavailable.');
      await manager.query(
        'UPDATE commercial_stripe_accounts SET checkout_session_id=$2 WHERE user_id=$1',
        [user.id, session.id],
      );
      return { url: session.url };
    });
  }

  @Post('portal')
  async portal(@Req() req: AuthenticatedRequest) {
    const { stripe } = requireStripe();
    const [account] = await this.data.query<BillingAccount[]>(accountQuery, [
      req.authUser!.id,
    ]);
    if (!account) throw new BadRequestException('Billing account not found.');
    const portal = await stripe.billingPortal.sessions.create({
      customer: account.customerId,
      return_url: frontendSubscription(),
    });
    return { url: portal.url };
  }

  @Public()
  @SignedWebhook()
  @Post('stripe-webhook')
  @HttpCode(200)
  async webhook(
    @Req() req: RawBodyRequest<AuthenticatedRequest>,
    @Headers('stripe-signature') signature?: string,
  ) {
    const config = requireStripe();
    const { stripe, webhook } = config;
    if (!signature || !req.rawBody)
      throw new BadRequestException('Stripe signature required.');
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.rawBody, signature, webhook);
    } catch {
      throw new BadRequestException('Invalid Stripe signature.');
    }
    return applyStripeEvent(this.data, config, event);
  }
}

export async function applyStripeEvent(
  data: DataSource,
  config: ReturnType<typeof requireStripe>,
  event: Stripe.Event,
) {
  const { stripe, prices } = config;
  if (event.livemode)
    throw new BadRequestException('Live events are disabled.');
  if (
    event.type === 'invoice.finalized' ||
    event.type === 'invoice.paid' ||
    event.type === 'invoice.payment_failed' ||
    event.type === 'invoice.voided' ||
    event.type === 'invoice.marked_uncollectible' ||
    event.type === 'refund.created' ||
    event.type === 'refund.updated' ||
    event.type === 'refund.failed'
  ) {
    const objectId = event.data.object.id;
    return data.transaction(async (manager) => {
      if (!(await recordEvent(manager, event))) return { received: true };
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [objectId],
      );
      if (
        event.type === 'refund.created' ||
        event.type === 'refund.updated' ||
        event.type === 'refund.failed'
      ) {
        const refund = await stripe.refunds.retrieve(objectId);
        const chargeId = externalCustomerId(refund.charge);
        if (refund.currency === 'eur' && chargeId) {
          const charge = await stripe.charges.retrieve(chargeId);
          if (!charge.livemode)
            await saveBillingRecord(manager, {
              id: refund.id,
              customer: externalCustomerId(charge.customer),
              kind: 'refund',
              status: refund.status ?? 'pending',
              billed: 0,
              paid: refund.status === 'succeeded' ? refund.amount : 0,
              outstanding: 0,
              occurredAt: refund.created,
              paidAt: refund.status === 'succeeded' ? refund.created : null,
            });
        }
      } else {
        const invoice = await stripe.invoices.retrieve(objectId);
        if (
          !invoice.livemode &&
          invoice.currency === 'eur' &&
          invoice.parent?.type === 'subscription_details'
        ) {
          const refused =
            invoice.status === 'open' &&
            invoice.attempt_count > 0 &&
            invoice.amount_remaining > 0;
          await saveBillingRecord(manager, {
            id: invoice.id,
            customer: externalCustomerId(invoice.customer),
            kind: 'invoice',
            status: refused ? 'refused' : (invoice.status ?? 'draft'),
            billed: Math.max(invoice.total, 0),
            paid: invoice.amount_paid,
            outstanding: invoice.amount_remaining,
            occurredAt: invoice.created,
            paidAt: invoice.status_transitions.paid_at,
          });
        }
      }
      return { received: true };
    });
  }
  if (
    event.type !== 'customer.subscription.created' &&
    event.type !== 'customer.subscription.updated' &&
    event.type !== 'customer.subscription.deleted' &&
    event.type !== 'customer.subscription.paused' &&
    event.type !== 'customer.subscription.resumed'
  )
    return { received: true };
  const incoming = event.data.object;
  const customer =
    typeof incoming.customer === 'string'
      ? incoming.customer
      : incoming.customer.id;
  return data.transaction(async (manager) => {
    if (!(await recordEvent(manager, event))) return { received: true };
    const [account] = await manager.query<
      { subscriptionId: string | null; status: string }[]
    >(
      `
        SELECT subscription_id AS "subscriptionId",status FROM commercial_stripe_accounts
        WHERE customer_id=$1 FOR UPDATE
      `,
      [customer],
    );
    if (!account) return { received: true };
    const subscription = await stripe.subscriptions.retrieve(incoming.id);
    if (
      account.subscriptionId &&
      account.subscriptionId !== subscription.id &&
      !dead.has(account.status)
    )
      return { received: true };
    if (
      account.subscriptionId &&
      account.subscriptionId !== subscription.id &&
      dead.has(subscription.status)
    )
      return { received: true };
    const item = subscription.items.data[0];
    const [version] = await manager.query<{ period: Period }[]>(
      "SELECT period FROM commercial_price_versions WHERE plan_code='premium' AND stripe_price_id=$1",
      [item?.price.id ?? null],
    );
    const period =
      version?.period ??
      (item?.price.id === prices.month
        ? 'month'
        : item?.price.id === prices.year
          ? 'year'
          : null);
    const status =
      period && subscription.items.data.length === 1
        ? subscription.status
        : 'unrecognized';
    await manager.query(
      `
        UPDATE commercial_stripe_accounts SET subscription_id=$2,status=$3,interval=$4,renews_until=$5,
          cancel_scheduled=$6,recurring_cents=$7,grace_since=CASE
            WHEN $3='past_due' AND status='active' THEN statement_timestamp()
            WHEN $3='past_due' AND status='past_due' THEN grace_since
            WHEN $3='active' THEN NULL ELSE grace_since END,updated_at=now()
        WHERE customer_id=$1
      `,
      [
        customer,
        subscription.id,
        status,
        period,
        item ? new Date(item.current_period_end * 1000) : null,
        subscription.cancel_at_period_end || subscription.cancel_at !== null,
        period ? (item?.price.unit_amount ?? null) : null,
      ],
    );
    if (status === 'past_due' && account.status === 'active') {
      await manager.query(
        `INSERT INTO account_mail(user_id,kind,reference)
      SELECT user_id,'renewal',extract(epoch FROM grace_since)::text
      FROM commercial_stripe_accounts WHERE customer_id=$1 AND grace_since IS NOT NULL
      ON CONFLICT DO NOTHING`,
        [customer],
      );
    }
    return { received: true };
  });
}

async function recordEvent(manager: EntityManager, event: Stripe.Event) {
  const [record] = await manager.query<unknown[]>(
    'INSERT INTO commercial_stripe_events(id,event_type) VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING id',
    [event.id, event.type],
  );
  return Boolean(record);
}

function externalCustomerId(customer: string | { id: string } | null) {
  return typeof customer === 'string' ? customer : (customer?.id ?? null);
}

type BillingRecord = {
  id: string;
  customer: string | null;
  kind: 'invoice' | 'refund';
  status: string;
  billed: number;
  paid: number;
  outstanding: number;
  occurredAt: number;
  paidAt: number | null;
};
async function saveBillingRecord(
  manager: EntityManager,
  record: BillingRecord,
) {
  await manager.query(
    `INSERT INTO commercial_billing_records(source_id,user_id,origin,kind,status,billed_cents,paid_cents,outstanding_cents,occurred_at,paid_at)
       SELECT $1,user_id,'stripe',$2,$3,$4,$5,$6,to_timestamp($7),to_timestamp($8)
       FROM commercial_stripe_accounts WHERE customer_id=$9
       ON CONFLICT(source_id) DO UPDATE SET status=excluded.status,billed_cents=excluded.billed_cents,
         paid_cents=excluded.paid_cents,outstanding_cents=excluded.outstanding_cents,
         paid_at=CASE WHEN excluded.kind='refund' THEN greatest(commercial_billing_records.paid_at,excluded.paid_at)
           ELSE excluded.paid_at END,updated_at=statement_timestamp()`,
    [
      record.id,
      record.kind,
      record.status,
      record.billed,
      record.paid,
      record.outstanding,
      record.occurredAt,
      record.paidAt,
      record.customer,
    ],
  );
}
