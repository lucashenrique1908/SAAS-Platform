import { createHmac, randomBytes } from 'node:crypto';
import { it, expect, vi } from 'vitest';
import { authentic, receipt, ranks } from './receipts.js';
it('validates signed Twilio form including all fields and callback URL', () => {
  const key = randomBytes(24).toString('hex'),
    url = 'https://example.test/communication/twilio';
  const form = {
    MessageStatus: 'delivered',
    MessageSid: 'SM' + '1'.repeat(32),
    AccountSid: 'AC' + '2'.repeat(32),
  };
  const sig = createHmac('sha1', key)
    .update(
      url +
        'AccountSid' +
        form.AccountSid +
        'MessageSid' +
        form.MessageSid +
        'MessageStatusdelivered',
    )
    .digest('base64');
  expect(authentic(form, url, sig, key)).toBe(true);
  expect(authentic({ ...form, MessageStatus: 'failed' }, url, sig, key)).toBe(
    false,
  );
  expect(authentic(form, url + 'x', sig, key)).toBe(false);
});
it('stores status only once per provider with terminal delivery priority', async () => {
  const query = vi.fn();
  await receipt({ query } as never, 'resend', 'x', 'delivered');
  await receipt({ query } as never, 'twilio', 'x', 'sent');
  await receipt({ query } as never, 'resend', 'x', '__proto__');
  expect(query).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenCalledWith(
    expect.stringContaining('ON CONFLICT DO NOTHING'),
    ['resend', 'x', 'delivered', ranks.delivered],
  );
  expect(ranks.delivered).toBeGreaterThan(ranks.sent);
  expect(ranks.read).toBeGreaterThan(ranks.delivered);
});
