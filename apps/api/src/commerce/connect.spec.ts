import { describe, expect, it } from 'vitest';
import { connectAllocation } from './connect.js';
import { connectionOptions } from '../database/connection.js';
import { settlement } from './settlement.js';

it('allocates a simulated charge without shifting processor costs to the professional', () => {
  const params = { appointmentId: 'a', processor: 75, professional: 0 };
  expect(settlement({ ...params, model: 'central' }, 10000, 'a', 'b')).toEqual({
    commission: 200,
    establishment: 9725,
    professional: 0,
  });
  expect(
    settlement({ ...params, model: 'individual' }, 10000, 'a', 'b'),
  ).toEqual({ commission: 200, establishment: -75, professional: 9800 });
  expect(
    settlement(
      { ...params, model: 'split', professional: 5000 },
      10000,
      'a',
      'b',
    ),
  ).toEqual({ commission: 200, establishment: 4725, professional: 5000 });
  expect(() =>
    settlement({ ...params, model: 'split' }, 10000, 'a', 'b'),
  ).toThrow();
});

describe('Connect', () => {
  const recipient = {
    organizationId: 'a',
    account: 'acct_fixture',
    enabled: true,
  };
  it('keeps processing fees separate', () => {
    expect(connectAllocation(10000, recipient, 'a')).toMatchObject({
      commissionCents: 200,
      beforeProcessorFeesCents: 9800,
    });
    expect(connectAllocation(24, recipient, 'a').commissionCents).toBe(0);
    expect(connectAllocation(25, recipient, 'a').commissionCents).toBe(1);
  });
  it('rejects invalid amounts', () => {
    for (const n of [0, -1, 0.1, Infinity, Number.MAX_SAFE_INTEGER + 1])
      expect(() => connectAllocation(n, recipient, 'a')).toThrow();
  });
  it('rejects foreign and disabled recipients', () => {
    expect(() => connectAllocation(100, recipient, 'b')).toThrow();
    expect(() =>
      connectAllocation(100, { ...recipient, enabled: false }, 'a'),
    ).toThrow();
  });
  it('requires trusted certificates on managed databases', () => {
    for (const env of ['production', 'staging'])
      expect(connectionOptions(env).ssl).toEqual({ rejectUnauthorized: true });
    expect(connectionOptions('test').ssl).toBeUndefined();
  });
});
