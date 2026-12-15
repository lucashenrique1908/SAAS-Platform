import { it, expect, vi } from 'vitest';
import type Stripe from 'stripe';
import type { DataSource, EntityManager } from 'typeorm';
import { openCheckout, reconcileOrder } from './connect-orders.js';
import { verificationForm } from '../public-booking/booking-delivery.js';
import { guideInstruction } from './support-ai.js';
import { DeveloperIntegrationsService } from '../developers/developer-integrations.service.js';

const order = {
  id: 'order',
  gross: 1000,
  commission: 20,
  account_id: 'acct_example',
  session_id: null,
  intent_id: null,
  created_at: new Date(),
};
const checkout = {
  id: 'session',
  client_reference_id: 'order',
  amount_total: 1000,
  currency: 'eur',
  status: 'open',
  url: 'https://example.test/checkout',
  livemode: false,
};
it('uses the connected account and one stable key per order, without accepting a foreign checkout', async () => {
  const create = vi
    .fn()
    .mockResolvedValueOnce(checkout)
    .mockResolvedValueOnce({ ...checkout, client_reference_id: 'other' });
  const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;
  const query = vi.fn().mockResolvedValue([{}]);
  const data = { query } as unknown as DataSource;
  await openCheckout(data, stripe, order, 'https://example.test');
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({
      payment_intent_data: {
        application_fee_amount: 20,
        metadata: { order: 'order' },
      },
    }),
    { stripeAccount: 'acct_example', idempotencyKey: 'checkout-order' },
  );
  await expect(
    openCheckout(data, stripe, order, 'https://example.test'),
  ).rejects.toThrow();
  expect(query).toHaveBeenCalledTimes(1);
});
it('ignores a replay and refuses to reconcile a different account', async () => {
  const query = vi
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([order])
    .mockResolvedValueOnce([]);
  const manager = { query } as unknown as EntityManager;
  const stripe = {} as Stripe;
  expect(await reconcileOrder(manager, stripe, 'foreign', 'session')).toBe(
    false,
  );
  expect(
    await reconcileOrder(manager, stripe, 'acct_example', 'session', {
      id: 'e',
      type: 'checkout.session.completed',
    } as Stripe.Event),
  ).toBe(true);
  expect(query).toHaveBeenCalledTimes(3);
});
it('reconciles partial refunds, processor fees and disputes using the current charge', async () => {
  const query = vi.fn().mockResolvedValueOnce([order]);
  const retrieve = vi.fn().mockResolvedValue({
    ...checkout,
    status: 'complete',
    payment_intent: {
      id: 'payment',
      metadata: { order: 'order' },
      amount: 1000,
      currency: 'eur',
      application_fee_amount: 20,
      status: 'succeeded',
      latest_charge: {
        currency: 'eur',
        amount: 1000,
        amount_refunded: 200,
        disputed: true,
        balance_transaction: {
          currency: 'eur',
          fee_details: [
            { type: 'application_fee', amount: 20 },
            { type: 'stripe_fee', amount: 31 },
          ],
        },
      },
    },
  });
  await reconcileOrder(
    { query } as unknown as EntityManager,
    { checkout: { sessions: { retrieve } } } as unknown as Stripe,
    'acct_example',
    'session',
  );
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining('UPDATE connect_orders'),
    ['order', 'payment', 'succeeded', 200, true, 31],
  );
});
it('never falls back to SMS when a WhatsApp template is missing', () => {
  const args = ['+351910000001', '+351910000002', '012345'] as const;
  expect(() => verificationForm(...args, '')).toThrow();
  const data = verificationForm(...args, 'HX' + '1'.repeat(32));
  expect(data.has('Body')).toBe(false);
  expect(data.get('To')).toBe('whatsapp:' + args[0]);
  expect(verificationForm(...args).get('Body')).toContain('012345');
});
it('does not contact repositories for a project outside the caller profile', async () => {
  const query = vi.fn().mockResolvedValue([]);
  const service = new DeveloperIntegrationsService(
    {} as never,
    { query } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const list = vi.spyOn(service, 'gitlabRepositories');
  await expect(
    service.syncPublicProject('organization', 'user', 'gitlab', 'foreign'),
  ).rejects.toThrow();
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining('d.organization_id=$1 AND d.user_id=$2'),
    ['organization', 'user', 'foreign', 'gitlab'],
  );
  expect(list).not.toHaveBeenCalled();
});
it('limits recruitment prompts to interview questions', () => {
  expect(guideInstruction('recruitment')).toContain('Não avalie');
});
