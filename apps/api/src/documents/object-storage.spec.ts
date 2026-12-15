import { it, expect, vi } from 'vitest';
import { PrivateObjectStorage } from './object-storage.js';
it('restricts private storage paths and rejects overwrite and redirects', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(null, { status: 412 }));
  vi.stubGlobal('fetch', fetchMock);
  try {
    expect(
      () => new PrivateObjectStorage('http://example.test', 'fixture'),
    ).toThrow();
    const store = new PrivateObjectStorage(
      'https://example.test/private',
      'fixture',
    );
    await expect(store.get('../file.pdf')).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(
      store.put(
        'a'.repeat(36) + '/' + 'b'.repeat(36) + '.pdf',
        Buffer.from('fixture'),
      ),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        redirect: 'error',
        headers: expect.objectContaining({ 'if-none-match': '*' }),
      }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
