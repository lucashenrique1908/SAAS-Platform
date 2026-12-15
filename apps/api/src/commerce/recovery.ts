import type Stripe from 'stripe';
import type { DataSource } from 'typeorm';
type Pending = {
  id: string;
  model: string;
  account_id: string;
  gross: number;
  created_at: Date;
};
export async function locate(stripe: Stripe, row: Pending) {
  const after = Math.floor(row.created_at.getTime() / 1000) - 300;
  const options =
    row.model === 'central' ? { stripeAccount: row.account_id } : {};
  let cursor: string | undefined;
  let match: string | undefined;
  for (let i = 0; i < 10; i++) {
    const page = await stripe.checkout.sessions.list(
      {
        created: { gte: after, lte: after + 87000 },
        limit: 100,
        starting_after: cursor,
      },
      options,
    );
    for (const s of page.data) {
      if (s.client_reference_id !== row.id) continue;
      if (
        match ||
        s.livemode !== false ||
        s.mode !== 'payment' ||
        s.currency !== 'eur' ||
        s.amount_total !== row.gross ||
        !s.id
      )
        return;
      match = s.id;
    }
    if (!page.has_more) return match;
    cursor = page.data.at(-1)?.id;
    if (!cursor) return;
  }
}
export async function recover(
  data: DataSource,
  stripe: Stripe,
  id: string,
  org: string,
) {
  const [row] = await data.query<Pending[]>(
    "SELECT * FROM connect_orders WHERE id=$1 AND organization_id=$2 AND session_id IS NULL AND status='reserved'",
    [id, org],
  );
  if (!row) return;
  const ref = await locate(stripe, row).catch(() => undefined);
  return data.transaction(async (m) => {
    const updated = await m.query<unknown[]>(
      `WITH changed AS (UPDATE connect_orders SET session_id=$3,reconciliation=$4,updated_at=now()
 WHERE id=$1 AND organization_id=$2 AND session_id IS NULL AND status='reserved' RETURNING id) SELECT id FROM changed`,
      [id, org, ref ?? null, ref ? 'pending' : 'review'],
    );
    if (!updated.length) return { reconciled: false };
    const kind = ref ? 'matched' : 'indeterminate';
    await m.query(
      'INSERT INTO connect_order_events(event_id,order_id,kind) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      ['recovery-' + kind + '-' + id, id, kind],
    );
    return { reconciled: false, recovery: kind };
  });
}
