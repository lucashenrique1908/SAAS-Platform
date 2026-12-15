import { it, expect, vi } from 'vitest';
import { shares, settleDistribution } from './distribution.js';
it('requires explicit distribution and reserves fees for the company', () => {
  expect(shares(10000, 300, 'individual')).toEqual({
    professional: 9800,
    company: 0,
    feeDue: 300,
    commission: 200,
  });
  expect(shares(10000, 300, 'split', 6000)).toEqual({
    professional: 6000,
    company: 3500,
    feeDue: 0,
    commission: 200,
  });
  expect(() => shares(10000, 300, 'split')).toThrow();
  expect(() => shares(10000, 300, 'split', 9600)).toThrow();
});
it('recovers the missing leg after partial transfer and ignores event replay', async () => {
  vi.stubEnv('CONNECT_DISTRIBUTION_APPROVED', 'true');
  try {
    const row = {
      session_id: 's',
      gross: 10000,
      professional_cents: 6000,
      model: 'split',
      beneficiary: 'p',
      account_id: 'c',
    };
    const query = vi.fn((sql: string) =>
      sql.includes('FOR UPDATE') ? [row] : [],
    );
    const data = {
      transaction: (fn: (m: unknown) => unknown) => fn({ query }),
    };
    const create = vi.fn().mockResolvedValue({ id: 'new' });
    const retrieve = vi.fn().mockResolvedValue({
      id: 's',
      currency: 'eur',
      amount_total: 10000,
      client_reference_id: 'order',
      payment_intent: {
        status: 'succeeded',
        metadata: { order: 'order' },
        transfer_group: 'order',
        latest_charge: {
          id: 'ch',
          amount: 10000,
          paid: true,
          currency: 'eur',
          amount_refunded: 0,
          balance_transaction: { currency: 'eur', fee: 300 },
        },
      },
    });
    const stripe = {
      checkout: { sessions: { retrieve } },
      transfers: {
        create,
        list: vi.fn().mockResolvedValue({
          data: [
            {
              id: 'prior',
              destination: 'p',
              currency: 'eur',
              amount: 6000,
              source_transaction: 'ch',
            },
          ],
        }),
      },
    };
    await settleDistribution(data as never, stripe as never, 'order');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ destination: 'c', amount: 3500 }),
      { idempotencyKey: 'settle-order-c' },
    );
    await settleDistribution(
      data as never,
      stripe as never,
      'order',
      undefined,
      { id: 'dup' } as never,
    );
    expect(create).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllEnvs();
  }
});
