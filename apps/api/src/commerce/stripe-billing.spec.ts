import { describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import type { DataSource } from 'typeorm';
import { applyStripeEvent } from './stripe-billing.js';

describe('Stripe Test Mode financial records', () => {
  it('queues one warning when the provider keeps a subscription past due', async () => {
    const statements: string[] = [];
    let status = 'active';
    const query = (sql: string) => {
      statements.push(sql);
      if (sql.includes('commercial_stripe_events')) return [{ id: 'event' }];
      if (sql.includes('FOR UPDATE'))
        return [{ subscriptionId: 'sub_demo', status }];
      if (sql.includes('commercial_price_versions'))
        return [{ period: 'month' }];
      if (sql.includes('UPDATE commercial_stripe_accounts'))
        status = 'past_due';
      return [];
    };
    const data = {
      transaction: (
        work: (manager: { query: typeof query }) => Promise<unknown>,
      ) => work({ query }),
    } as unknown as DataSource;
    const config = {
      stripe: {
        subscriptions: {
          retrieve: vi.fn().mockResolvedValue({
            id: 'sub_demo',
            status: 'past_due',
            cancel_at: null,
            cancel_at_period_end: false,
            items: {
              data: [
                {
                  price: { id: 'price_demo', unit_amount: 599 },
                  current_period_end: 1000,
                },
              ],
            },
          }),
        },
      },
    } as unknown as Parameters<typeof applyStripeEvent>[1];
    for (const id of ['evt_first', 'evt_retry']) {
      const event = {
        id,
        type: 'customer.subscription.updated',
        livemode: false,
        data: { object: { id: 'sub_demo', customer: 'cus_demo' } },
      } as unknown as Stripe.Event;
      await applyStripeEvent(data, config, event);
    }
    expect(
      statements.filter((sql) => sql.includes('INSERT INTO account_mail')),
    ).toHaveLength(1);
  });
  it('uses the canonical invoice and ignores a repeated event', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'evt_paid' }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const data = {
      transaction: (
        work: (manager: { query: typeof query }) => Promise<unknown>,
      ) => work({ query }),
    } as unknown as DataSource;
    const retrieve = vi.fn().mockResolvedValue({
      id: 'in_demo',
      livemode: false,
      customer: 'cus_demo',
      currency: 'eur',
      parent: { type: 'subscription_details' },
      status: 'paid',
      attempt_count: 2,
      total: 599,
      amount_paid: 599,
      amount_remaining: 0,
      created: 100,
      status_transitions: { paid_at: 150 },
    });
    const config = {
      stripe: { invoices: { retrieve } },
    } as unknown as Parameters<typeof applyStripeEvent>[1];
    const event = {
      id: 'evt_paid',
      type: 'invoice.paid',
      livemode: false,
      created: 150,
      data: { object: { id: 'in_demo', amount_paid: 0 } },
    } as unknown as Stripe.Event;

    await expect(applyStripeEvent(data, config, event)).resolves.toEqual({
      received: true,
    });
    await expect(applyStripeEvent(data, config, event)).resolves.toEqual({
      received: true,
    });
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(retrieve).toHaveBeenCalledWith('in_demo');
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO commercial_billing_records'),
      ['in_demo', 'invoice', 'paid', 599, 599, 0, 100, 150, 'cus_demo'],
    );
  });

  it('records a successful refund separately from its charge', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'evt_refund' }]);
    const data = {
      transaction: (
        work: (manager: { query: typeof query }) => Promise<unknown>,
      ) => work({ query }),
    } as unknown as DataSource;
    const config = {
      stripe: {
        refunds: {
          retrieve: vi.fn().mockResolvedValue({
            id: 're_demo',
            charge: 'ch_demo',
            status: 'succeeded',
            currency: 'eur',
            amount: 125,
            created: 500,
          }),
        },
        charges: {
          retrieve: vi.fn().mockResolvedValue({
            id: 'ch_demo',
            livemode: false,
            amount_refunded: 599,
            customer: 'cus_demo',
          }),
        },
      },
    } as unknown as Parameters<typeof applyStripeEvent>[1];
    const event = {
      id: 'evt_refund',
      type: 'refund.updated',
      livemode: false,
      created: 505,
      data: { object: { id: 're_demo' } },
    } as unknown as Stripe.Event;

    await expect(applyStripeEvent(data, config, event)).resolves.toEqual({
      received: true,
    });
    expect(query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('INSERT INTO commercial_billing_records'),
      ['re_demo', 'refund', 'succeeded', 0, 125, 0, 500, 500, 'cus_demo'],
    );
  });
});
