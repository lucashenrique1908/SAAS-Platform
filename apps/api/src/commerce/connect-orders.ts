import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type Stripe from 'stripe';
import type { DataSource, EntityManager } from 'typeorm';
import { connectAllocation } from './connect.js';
type Order = {
  id: string;
  account_id: string;
  gross: number;
  commission: number;
  session_id: string | null;
  intent_id: string | null;
  created_at: Date;
};
export async function reserveOrder(
  data: DataSource,
  org: string,
  appointment: string,
) {
  return data.transaction(async (m) => {
    const [row] = await m.query<{ gross: number; account_id: string }[]>(
      `SELECT a.price_cents_snapshot AS gross,c.account_id FROM barber_appointments a
 JOIN organizations o ON o.id=a.organization_id AND o.country='PT' AND o.is_active
 JOIN organization_modules mo ON mo.organization_id=o.id AND mo.key='barber' AND mo.enabled
 JOIN payment_method_candidates p ON p.country=o.country AND 'card'=ANY(p.methods)
 JOIN connect_accounts c ON c.organization_id=o.id AND c.charges AND c.payouts
 WHERE a.organization_id=$1 AND a.id=$2 AND a.status IN ('CONFIRMED','COMPLETED') AND a.price_cents_snapshot BETWEEN 50 AND 10000000 FOR UPDATE OF a`,
      [org, appointment],
    );
    if (!row) throw new NotFoundException();
    const manual = await m.query<unknown[]>(
      'SELECT 1 FROM barber_payment_movements WHERE organization_id=$1 AND appointment_id=$2',
      [org, appointment],
    );
    if (manual.length) throw new ConflictException();
    const allocation = connectAllocation(
      row.gross,
      { account: row.account_id, enabled: true, organizationId: org },
      org,
    );
    const [order] = await m.query<Order[]>(
      `INSERT INTO connect_orders(organization_id,appointment_id,account_id,gross,commission)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(organization_id,appointment_id) DO UPDATE SET gross=connect_orders.gross
 WHERE connect_orders.model='central' AND connect_orders.reconciliation<>'review' AND connect_orders.gross=excluded.gross AND connect_orders.account_id=excluded.account_id AND connect_orders.status IN ('reserved','open') RETURNING *`,
      [org, appointment, row.account_id, row.gross, allocation.commissionCents],
    );
    if (!order) throw new ConflictException();
    return order;
  });
}
export async function openCheckout(
  data: DataSource,
  stripe: Stripe,
  order: Order,
  returnUrl: string,
) {
  const options = { stripeAccount: order.account_id };
  if (
    !order.session_id &&
    Date.now() - order.created_at.getTime() > 23 * 3600000
  )
    throw new ConflictException('Reconciliation required');
  const session = order.session_id
    ? await stripe.checkout.sessions.retrieve(order.session_id, {}, options)
    : await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          client_reference_id: order.id,
          success_url: returnUrl,
          cancel_url: returnUrl,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: 'eur',
                unit_amount: order.gross,
                product_data: { name: 'Serviço reservado' },
              },
            },
          ],
          payment_intent_data: {
            application_fee_amount: order.commission,
            metadata: { order: order.id },
          },
        },
        { ...options, idempotencyKey: 'checkout-' + order.id },
      );
  if (
    session.livemode ||
    session.client_reference_id !== order.id ||
    session.amount_total !== order.gross ||
    session.currency !== 'eur' ||
    session.status !== 'open' ||
    !session.url
  )
    throw new ConflictException();
  const rows = await data.query<unknown[]>(
    "WITH changed AS (UPDATE connect_orders SET session_id=$1,status='open',updated_at=now() WHERE id=$2 AND account_id=$3 AND reconciliation<>'review' AND status IN ('reserved','open') AND (session_id IS NULL OR session_id=$1) RETURNING id) SELECT id FROM changed",
    [session.id, order.id, order.account_id],
  );
  if (!rows.length) throw new ConflictException();
  return { url: session.url };
}
export async function reconcileOrder(
  m: EntityManager,
  stripe: Stripe,
  account: string,
  sessionId: string,
  event?: Stripe.Event,
) {
  const [order] = await m.query<Order[]>(
    'SELECT * FROM connect_orders WHERE session_id=$1 AND account_id=$2 FOR UPDATE',
    [sessionId, account],
  );
  if (!order) return false;
  if (event) {
    const inserted = await m.query<unknown[]>(
      'INSERT INTO connect_order_events(event_id,order_id,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING event_id',
      [event.id, order.id, event.type],
    );
    if (!inserted.length) return true;
  }
  const session = await stripe.checkout.sessions.retrieve(
    sessionId,
    { expand: ['payment_intent.latest_charge.balance_transaction'] },
    { stripeAccount: account },
  );
  if (
    session.livemode ||
    session.id !== sessionId ||
    session.client_reference_id !== order.id ||
    session.amount_total !== order.gross ||
    session.currency !== 'eur'
  )
    throw new ServiceUnavailableException();
  const intent = session.payment_intent;
  if (
    typeof intent === 'string' ||
    (order.intent_id && order.intent_id !== intent?.id)
  )
    throw new ConflictException();
  if (
    intent &&
    (intent.livemode ||
      intent.amount !== order.gross ||
      intent.currency !== 'eur' ||
      intent.metadata.order !== order.id ||
      intent.application_fee_amount !== order.commission)
  )
    throw new ConflictException();
  const charge = intent?.latest_charge;
  if (
    typeof charge === 'string' ||
    (charge &&
      (charge.livemode ||
        charge.amount !== order.gross ||
        charge.currency !== 'eur'))
  )
    throw new ConflictException();
  const balance = charge?.balance_transaction;
  const fee =
    balance && typeof balance !== 'string' && balance.currency === 'eur'
      ? balance.fee_details
          .filter((f) => f.type !== 'application_fee')
          .reduce((n, f) => n + f.amount, 0)
      : null;
  const status =
    session.status === 'expired' && (!intent || intent.status === 'canceled')
      ? 'canceled'
      : (intent?.status ?? 'open');
  await m.query(
    'UPDATE connect_orders SET intent_id=$2,status=$3,refunded=$4,disputed=$5,processor_fee=$6,updated_at=now() WHERE id=$1',
    [
      order.id,
      intent?.id ?? null,
      status,
      charge?.amount_refunded ?? 0,
      charge?.disputed ?? false,
      fee,
    ],
  );
  if (charge && intent?.status === 'succeeded') {
    await m.query(
      `INSERT INTO connect_movements(order_id,kind,ref,amount)
      VALUES ($1,'charge',$2,$3),($1,'commission',$2,-$4::integer) ON CONFLICT DO NOTHING`,
      [order.id, charge.id, order.gross, order.commission],
    );
    if (fee !== null)
      await m.query(
        "INSERT INTO connect_movements(order_id,kind,ref,amount) VALUES($1,'fee',$2,-$3::integer) ON CONFLICT DO NOTHING",
        [order.id, charge.id, fee],
      );
    await m.query('UPDATE connect_orders SET reconciliation=$2 WHERE id=$1', [
      order.id,
      charge.disputed || charge.amount_refunded
        ? 'review'
        : fee === null
          ? 'pending'
          : 'settled',
    ]);
  }
  return true;
}
