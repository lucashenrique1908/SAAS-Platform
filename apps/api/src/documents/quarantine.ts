import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { FileStorage } from './file-storage.js';

export interface MalwareScanner {
  scan(content: Buffer): Promise<'clean' | 'infected' | 'unknown'>;
}

// Only the inspected snapshot can enter the private storage adapter.
export async function publishPdf(
  storage: FileStorage,
  scanner: MalwareScanner,
  key: string,
  file: { name: string; mime: string; data: Buffer },
  maxBytes: number,
) {
  const snapshot = await checkedPdf(scanner, file, maxBytes);
  await storage.put(key, snapshot);
}
export async function checkedPdf(
  scanner: MalwareScanner,
  file: { name: string; mime: string; data: Buffer },
  maxBytes: number,
) {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= 0 ||
    file.data.length > maxBytes ||
    !/^[\p{L}\p{N} _-]{1,120}\.pdf$/iu.test(file.name) ||
    file.mime !== 'application/pdf'
  )
    throw new BadRequestException('Invalid PDF');
  const snapshot = Buffer.from(file.data);
  const text = snapshot.toString('latin1');
  if (
    !/^%PDF-\d\.\d/.test(text) ||
    !/%%EOF\s*$/.test(text) ||
    /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia)\b|<script/i.test(
      text,
    ) ||
    snapshot.includes(Buffer.from([80, 75, 3, 4]))
  )
    throw new BadRequestException('Invalid PDF');
  await requireClean(scanner, snapshot);
  return snapshot;
}
export async function requireClean(scanner: MalwareScanner, snapshot: Buffer) {
  const verdict = await scanner
    .scan(Buffer.from(snapshot))
    .catch(() => 'unknown');
  if (verdict === 'infected') throw new BadRequestException('Rejected file');
  if (verdict !== 'clean')
    throw new ServiceUnavailableException('Scan unavailable');
}
