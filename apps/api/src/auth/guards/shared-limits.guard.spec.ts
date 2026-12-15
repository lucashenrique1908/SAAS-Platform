import { expect, vi, it } from 'vitest';
import { consume } from './shared-limits.guard.js';
it('denies a depleted quota and never persists a raw identifier', async () => {
  const query = vi.fn().mockResolvedValue([]);
  await expect(
    consume({ query }, 'support', 'user:fixture'),
  ).rejects.toMatchObject({ status: 429 });
  const [statement, params] = query.mock.calls[0];
  expect(statement).toContain('ON CONFLICT');
  expect(params[0]).toMatch(/^[a-f0-9]{64}$/);
});
