import { it, expect } from 'vitest';
import { randomBytes, createHmac } from 'node:crypto';
import { budgetSummary, signedCheck } from './monitoring.js';
it('rejects altered checks and stale deliveries', () => {
  const key = randomBytes(32).toString('hex'),
    body = Buffer.from('{}'),
    time = String(Math.floor(Date.now() / 1000));
  const sign = (t: string) =>
    createHmac('sha256', key)
      .update(t + '.')
      .update(body)
      .digest('hex');
  expect(signedCheck(body, time, sign(time), key)).toBe(true);
  expect(signedCheck(Buffer.from('[]'), time, sign(time), key)).toBe(false);
  expect(signedCheck(body, '1000000000', sign('1000000000'), key)).toBe(false);
});
it('does not make up a budget', () => {
  expect(budgetSummary('200')).toBeNull();
  expect(budgetSummary('200', '200')).toEqual({ limit: 200, exhausted: true });
});
