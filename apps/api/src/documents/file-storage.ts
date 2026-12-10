import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { BadRequestException } from '@nestjs/common';

export const FILE_STORAGE = Symbol('FILE_STORAGE');

export interface FileStorage {
  put(storageKey: string, content: Buffer): Promise<void>;
  get(storageKey: string): Promise<Buffer>;
  remove(storageKey: string): Promise<void>;
}

export class LocalFileStorage implements FileStorage {
  private readonly root: string;

  constructor(directory: string) {
    this.root = resolve(directory);
  }

  async put(storageKey: string, content: Buffer): Promise<void> {
    const path = this.safePath(storageKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, {
      flag: 'wx',
      mode: 0o600,
    });
  }

  async get(storageKey: string): Promise<Buffer> {
    return readFile(this.safePath(storageKey));
  }

  async remove(storageKey: string): Promise<void> {
    await unlink(this.safePath(storageKey));
  }

  private safePath(key: string): string {
    const path = resolve(this.root, key);
    const rel = relative(this.root, path);
    if (!key || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) {
      throw new BadRequestException('Invalid file path.');
    }
    return path;
  }
}
