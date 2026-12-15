import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FileStorage } from './file-storage.js';

// Private gateway contract. The gateway must enforce create-only PUT and deny anonymous reads.
export class PrivateObjectStorage implements FileStorage {
  private readonly base: URL;
  constructor(
    endpoint: string,
    private readonly token: string,
  ) {
    this.base = new URL(endpoint);
    if (
      this.base.protocol !== 'https:' ||
      this.base.search ||
      this.base.hash ||
      this.base.username ||
      this.base.password ||
      !token.trim()
    )
      throw new Error('Invalid storage configuration');
    if (!this.base.pathname.endsWith('/')) this.base.pathname += '/';
  }
  private async request(
    key: string,
    method: 'GET' | 'PUT' | 'DELETE',
    content?: Buffer,
  ) {
    if (!/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(pdf|jpg|webp|png)$/.test(key))
      throw new BadRequestException('Invalid storage key');
    try {
      const response = await fetch(new URL(key, this.base), {
        method,
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
        headers: {
          authorization: 'Bearer ' + this.token,
          ...(method === 'PUT'
            ? {
                'if-none-match': '*',
                'content-type': 'application/octet-stream',
              }
            : {}),
        },
        body: content ? new Uint8Array(content) : undefined,
      });
      if (!response.ok && !(method === 'DELETE' && response.status === 404))
        throw new Error();
      if (method !== 'GET') {
        await response.body?.cancel();
        return Buffer.alloc(0);
      }
      if (!response.body || response.status !== 200) throw new Error();
      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 10 * 1024 * 1024) {
          await reader.cancel();
          throw new Error();
        }
        chunks.push(Buffer.from(value));
      }
      if (!bytes) throw new Error();
      return Buffer.concat(chunks);
    } catch {
      throw new ServiceUnavailableException('Storage unavailable');
    }
  }
  async put(key: string, content: Buffer) {
    if (!content.length || content.length > 10 * 1024 * 1024)
      throw new BadRequestException();
    await this.request(key, 'PUT', content);
  }
  get(key: string) {
    return this.request(key, 'GET');
  }
  async remove(key: string) {
    await this.request(key, 'DELETE');
  }
}
