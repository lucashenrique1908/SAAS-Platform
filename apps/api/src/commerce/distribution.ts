import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type Stripe from 'stripe';
import type { DataSource } from 'typeorm';

export function shares(
  gross: number,
  fee: number,
  mode: 'split' | 'individual',
  amount?: number,
) {
  const commission = Number((BigInt(gross) + 25n) / 50n);
  const net = gross - commission;
  if (
    !Number.isSafeInteger(gross) ||
    gross < 50 ||
    !Number.isInteger(fee) ||
    fee < 0 ||
    fee >= net
  )
    throw new ConflictException();
  if (mode === 'individual' && amount !== undefined)
    throw new ConflictException();
  const professional = mode === 'individual' ? net : (amount ?? 0);
  if (
    !Number.isInteger(professional) ||
    professional <= 0 ||
    (mode === 'split' && professional >= net - fee)
  )
    throw new ConflictException();
  return {
    professional,
    company: mode === 'individual' ? 0 : net - fee - professional,
    feeDue: mode === 'individual' ? fee : 0,
    commission,
  };
}
type Row = {
  id: string;
  organization_id: string;
  account_id: string;
  beneficiary: string;
  model: 'split' | 'individual';
  professional_cents: number;
  gross: number;
  session_id: string | null;
  created_at: Date;
};
export function approved(mode: string) {
  if (
    process.env.CONNECT_DISTRIBUTION_APPROVED !== 'true' ||
    (mode === 'individual' &&
      process.env.CONNECT_FEE_RECEIVABLE_APPROVED !== 'true')
  )
    throw new ServiceUnavailableException('Distribution disabled');
}
export async function distributionCheckout(
  data: DataSource,
  stripe: Stripe,
  org: string,
  appointment: string,
  mode: Row['model'],
  amount: number | undefined,
  url: string,
) {
  approved(mode);
  const row = await data.transaction(async (m) => {
    const [a] = await m.query<
      {
        professional_id: string;
        account_id: string;
        beneficiary: string;
        gross: number;
      }[]
    >(
      `SELECT a.professional_id,c.account_id,b.account_id AS beneficiary,a.price_cents_snapshot AS gross
 FROM barber_appointments a JOIN organizations o ON o.id=a.organization_id AND o.country='PT' AND o.is_active
 JOIN organization_modules mo ON mo.organization_id=o.id AND mo.key='barber' AND mo.enabled
 JOIN payment_method_candidates pm ON pm.country=o.country AND 'card'=ANY(pm.methods)
 JOIN barber_professionals p ON p.id=a.professional_id AND p.organization_id=o.id AND p.is_active
 JOIN connect_professional_accounts b ON b.organization_id=o.id AND b.professional_id=p.id AND b.user_id=p.user_id
 JOIN organization_memberships u ON u.organization_id=o.id AND u.user_id=p.user_id
 JOIN connect_accounts c ON c.organization_id=o.id AND c.transfers AND c.payouts AND c.account_id<>b.account_id
 WHERE a.organization_id=$1 AND a.id=$2 AND a.status IN ('CONFIRMED','COMPLETED') AND a.price_cents_snapshot BETWEEN 50 AND 10000000 FOR UPDATE OF a`,
      [org, appointment],
    );
    if (!a) throw new NotFoundException();
    if (
      (
        await m.query<unknown[]>(
          'SELECT 1 FROM barber_payment_movements WHERE organization_id=$1 AND appointment_id=$2',
          [org, appointment],
        )
      ).length
    )
      throw new ConflictException();
    const split = shares(a.gross, 0, mode, amount);
    const account = await stripe.accounts.retrieve(a.beneficiary);
    if (
      account.id !== a.beneficiary ||
      account.country !== 'PT' ||
      !account.payouts_enabled ||
      account.capabilities?.transfers !== 'active'
    )
      throw new ConflictException();
    const [order] = await m.query<Row[]>(
      `INSERT INTO connect_orders(organization_id,appointment_id,account_id,gross,commission,model,beneficiary,professional_id,professional_cents)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(organization_id,appointment_id) DO UPDATE SET updated_at=now()
 WHERE connect_orders.model=excluded.model AND connect_orders.reconciliation<>'review' AND connect_orders.beneficiary=excluded.beneficiary AND connect_orders.account_id=excluded.account_id AND connect_orders.gross=excluded.gross AND connect_orders.professional_cents=excluded.professional_cents AND connect_orders.status IN ('reserved','open') RETURNING *`,
      [
        org,
        appointment,
        a.account_id,
        a.gross,
        split.commission,
        mode,
        a.beneficiary,
        a.professional_id,
        split.professional,
      ],
    );
    if (!order) throw new ConflictException();
    return order;
  });
  if (!row.session_id && Date.now() - row.created_at.getTime() > 82800000)
    throw new ConflictException();
  const session = row.session_id
    ? await stripe.checkout.sessions.retrieve(row.session_id)
    : await stripe.checkout.sessions.create(
        {
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          client_reference_id: row.id,
          success_url: url,
          cancel_url: url,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: 'eur',
                unit_amount: row.gross,
                product_data: { name: 'Serviço reservado' },
              },
            },
          ],
          payment_intent_data: {
            transfer_group: row.id,
            metadata: { order: row.id },
          },
        },
        { idempotencyKey: 'distribution-' + row.id },
      );
  if (
    session.livemode ||
    session.status !== 'open' ||
    session.amount_total !== row.gross ||
    session.client_reference_id !== row.id ||
    session.currency !== 'eur' ||
    !session.url
  )
    throw new ConflictException();
  const updated = await data.query<unknown[]>(
    "WITH changed AS (UPDATE connect_orders SET session_id=$1,status='open' WHERE id=$2 AND reconciliation<>'review' AND status IN ('reserved','open') AND (session_id IS NULL OR session_id=$1) RETURNING id) SELECT id FROM changed",
    [session.id, row.id],
  );
  if (!updated.length) throw new ConflictException();
  return { url: session.url };
}

export async function settleDistribution(
  data: DataSource,
  stripe: Stripe,
  id: string,
  org?: string,
  event?: Stripe.Event,
) {
  return data.transaction(async (m) => {
    const [r] = await m.query<Row[]>(
      "SELECT * FROM connect_orders WHERE id=$1 AND ($2::uuid IS NULL OR organization_id=$2) AND model<>'central' FOR UPDATE",
      [id, org ?? null],
    );
    if (!r?.session_id) throw new NotFoundException();
    if (event) {
      const seen = await m.query<unknown[]>(
        'INSERT INTO connect_order_events(event_id,order_id,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING order_id',
        [event.id, id, event.type],
      );
      if (!seen.length) return { duplicate: true };
    }
    const s = await stripe.checkout.sessions.retrieve(r.session_id, {
      expand: ['payment_intent.latest_charge.balance_transaction'],
    });
    if (
      s.livemode ||
      s.id !== r.session_id ||
      s.client_reference_id !== id ||
      s.amount_total !== r.gross ||
      s.currency !== 'eur'
    )
      throw new ConflictException();
    const intent = s.payment_intent;
    if (
      !intent ||
      typeof intent === 'string' ||
      intent.status !== 'succeeded'
    ) {
      if (
        s.status === 'expired' &&
        (!intent ||
          (typeof intent !== 'string' && intent.status === 'canceled'))
      )
        await m.query(
          "UPDATE connect_orders SET status='canceled' WHERE id=$1",
          [id],
        );
      return { pending: true };
    }
    const charge = intent.latest_charge;
    if (
      intent.livemode ||
      intent.transfer_group !== id ||
      intent.metadata.order !== id ||
      !charge ||
      typeof charge === 'string' ||
      charge.livemode ||
      !charge.paid ||
      charge.currency !== 'eur' ||
      charge.amount !== r.gross
    )
      throw new ConflictException();
    const balance = charge.balance_transaction;
    if (!balance || typeof balance === 'string' || balance.currency !== 'eur')
      throw new ServiceUnavailableException();
    const fee = balance.fee;
    const blocked = charge.disputed || charge.amount_refunded > 0;
    await m.query(
      "UPDATE connect_orders SET intent_id=$2,status='succeeded',processor_fee=$3,refunded=$4,disputed=$5,updated_at=now(),reconciliation='pending' WHERE id=$1",
      [id, intent.id, fee, charge.amount_refunded, charge.disputed],
    );
    const record = async (kind: string, ref: string, amount: number) => {
      await m.query(
        'INSERT INTO connect_movements(order_id,kind,ref,amount) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [id, kind, ref, amount],
      );
    };
    await record('charge', charge.id, r.gross);
    await record('fee', balance.id, -fee);
    const transfers = await stripe.transfers.list({
      transfer_group: id,
      limit: 100,
    });
    if (transfers.has_more) throw new ConflictException();
    for (const t of transfers.data) {
      if (
        t.livemode ||
        t.source_transaction !== charge.id ||
        t.currency !== 'eur' ||
        ![r.account_id, r.beneficiary].includes(String(t.destination))
      )
        throw new ConflictException();
      await record('transfer', t.id, -t.amount);
      if (t.amount_reversed) {
        const reversals = await stripe.transfers.listReversals(t.id, {
          limit: 100,
        });
        if (reversals.has_more) throw new ConflictException();
        for (const reversal of reversals.data)
          await record('reversal', reversal.id, reversal.amount);
      }
    }
    if (blocked) {
      if (charge.amount_refunded) {
        const refunds = await stripe.refunds.list({
          charge: charge.id,
          limit: 100,
        });
        if (refunds.has_more) throw new ConflictException();
        for (const refund of refunds.data)
          if (refund.status === 'succeeded')
            await record('refund', refund.id, -refund.amount);
      }
      if (charge.disputed) await record('dispute', charge.id, 0);
      if (
        charge.amount_refunded === r.gross &&
        process.env.CONNECT_FULL_REVERSAL_APPROVED === 'true'
      ) {
        for (const t of transfers.data)
          if (t.amount_reversed < t.amount) {
            const reversal = await stripe.transfers.createReversal(
              t.id,
              { amount: t.amount - t.amount_reversed },
              { idempotencyKey: 'reverse-' + t.id + '-' + t.amount_reversed },
            );
            await record('reversal', reversal.id, reversal.amount);
          }
      }
      await m.query(
        "UPDATE connect_orders SET reconciliation='review' WHERE id=$1",
        [id],
      );
      return { review: true };
    }
    approved(r.model);
    const plan = shares(
      r.gross,
      fee,
      r.model,
      r.model === 'split' ? r.professional_cents : undefined,
    );
    await m.query('UPDATE connect_orders SET fee_due=$2 WHERE id=$1', [
      id,
      plan.feeDue,
    ]);
    for (const [target, amount] of [
      [r.beneficiary, plan.professional],
      [r.account_id, plan.company],
    ] as const) {
      if (!amount) continue;
      const prior = transfers.data.filter((t) => t.destination === target);
      if (
        prior.length > 1 ||
        prior.some((t) => t.amount !== amount || t.amount_reversed)
      )
        throw new ConflictException();
      if (prior.length) continue;
      const t = await stripe.transfers.create(
        {
          amount,
          currency: 'eur',
          destination: target,
          transfer_group: id,
          source_transaction: charge.id,
        },
        { idempotencyKey: 'settle-' + id + '-' + target },
      );
      await record('transfer', t.id, -amount);
    }
    await m.query(
      "UPDATE connect_orders SET reconciliation='settled' WHERE id=$1",
      [id],
    );
    return { settled: true };
  });
}
