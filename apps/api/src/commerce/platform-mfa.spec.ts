import { describe, expect, it } from 'vitest';
import {
  decryptFactor,
  encodeBase32,
  encryptFactor,
  recoveryDigest,
  totpCode,
} from './platform-mfa-crypto.js';

describe('platform MFA primitives', () => {
  it('matches the RFC 6238 SHA-1 test vectors', () => {
    const secret = Buffer.from('12345678901234567890');
    expect(encodeBase32(secret)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totpCode(secret, Math.floor(59 / 30), 8)).toBe('94287082');
    expect(totpCode(secret, Math.floor(20000000000 / 30), 8)).toBe('65353130');
  });

  it('binds encrypted factors and recovery digests to the administrator', () => {
    const key = Buffer.alloc(32, 1);
    const secret = Buffer.alloc(20, 2);
    const encrypted = encryptFactor(secret, key, 'admin-a');
    expect(decryptFactor(encrypted, key, 'admin-a')).toEqual(secret);
    expect(() => decryptFactor(encrypted, key, 'admin-b')).toThrow();
    expect(recoveryDigest('code', key, 'admin-a')).not.toBe(
      recoveryDigest('code', key, 'admin-b'),
    );
  });
});
