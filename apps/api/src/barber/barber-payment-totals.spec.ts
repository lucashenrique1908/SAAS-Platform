import { describe, expect, it } from 'vitest';
import { paymentTotals } from './barber-payment-totals.js';

describe('Barber financial totals', () => {
  it.each([
    [3000, 0, 0, 0, 3000, 'PENDING'],
    [3000, 1000, 0, 1000, 2000, 'PARTIALLY_PAID'],
    [3000, 2500, 0, 2500, 500, 'PARTIALLY_PAID'],
    [3000, 3000, 0, 3000, 0, 'PAID'],
    [3000, 3000, 500, 2500, 500, 'PARTIALLY_PAID'],
    [3000, 3000, 3000, 0, 3000, 'REFUNDED'],
    [3000, 4000, 1000, 3000, 0, 'PAID'],
    [0, 0, 0, 0, 0, 'PAID'],
  ] as const)(
    'derives the exact balance for %d due, %d received and %d refunded',
    (due, gross, refunded, net, balance, status) => {
      expect(paymentTotals(due, gross, refunded)).toEqual({
        dueCents: due,
        grossCents: gross,
        refundedCents: refunded,
        netCents: net,
        balanceCents: balance,
        status,
        currency: 'EUR',
      });
    },
  );
});
