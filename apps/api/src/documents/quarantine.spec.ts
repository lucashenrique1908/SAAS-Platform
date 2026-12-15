import { it, expect, vi } from 'vitest';
import { publishPdf } from './quarantine.js';
it('isolates rejected and unverified files', async () => {
  const storage = { put: vi.fn(), get: vi.fn(), remove: vi.fn() };
  const file = {
    name: 'invoice.pdf',
    mime: 'application/pdf',
    data: Buffer.from('%PDF-1.7\n%%EOF'),
  };
  const scan = vi.fn();
  for (const bad of [
    { name: '../invoice.pdf' },
    { mime: 'text/html' },
    { data: Buffer.from('MZ') },
    { data: Buffer.from('%PDF-1.7 /JS %%EOF') },
  ]) {
    await expect(
      publishPdf(storage, { scan }, 'private/id', { ...file, ...bad }, 100),
    ).rejects.toThrow();
  }
  expect(scan).not.toHaveBeenCalled();
  scan
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce('infected')
    .mockResolvedValueOnce('unknown')
    .mockResolvedValueOnce('clean');
  for (let i = 0; i < 3; i++)
    await expect(
      publishPdf(storage, { scan }, 'private/id', file, 100),
    ).rejects.toThrow();
  expect(storage.put).not.toHaveBeenCalled();
  await publishPdf(storage, { scan }, 'private/id', file, 100);
  expect(storage.put).toHaveBeenCalledTimes(1);
});
