import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export function platformMfaKey() {
  const raw = process.env.PLATFORM_MFA_KEY;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) return null;
  return Buffer.from(raw, 'hex');
}

export function sameSecret(left: string, right: string) {
  return timingSafeEqual(
    createHash('sha256').update(left).digest(),
    createHash('sha256').update(right).digest(),
  );
}

export function encodeBase32(secret: Buffer) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let output = '',
    bits = 0,
    value = 0;
  for (const byte of secret) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(value >>> bits) & 31];
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

export function totpCode(secret: Buffer, step: number, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const signature = createHmac('sha1', secret).update(counter).digest();
  const offset = signature[signature.length - 1] & 15;
  return String(
    (signature.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits,
  ).padStart(digits, '0');
}

export function encryptFactor(secret: Buffer, key: Buffer, userId: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(userId));
  const payload = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), payload]).toString(
    'base64url',
  );
}

export function decryptFactor(value: string, key: Buffer, userId: string) {
  const payload = Buffer.from(value, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0, 12));
  cipher.setAAD(Buffer.from(userId));
  cipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([cipher.update(payload.subarray(28)), cipher.final()]);
}

export function recoveryDigest(code: string, key: Buffer, userId: string) {
  return createHmac('sha256', key)
    .update('platform-mfa-recovery:')
    .update(userId)
    .update(':')
    .update(code)
    .digest('hex');
}
