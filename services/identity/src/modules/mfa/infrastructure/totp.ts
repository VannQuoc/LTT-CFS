import { createHmac, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(secret: Buffer) {
  let encoded = '';
  let pending = 0;
  let bits = 0;
  for (const byte of secret) {
    pending = (pending << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += alphabet[(pending >>> bits) & 31];
    }
  }
  if (bits) encoded += alphabet[(pending << (5 - bits)) & 31];
  return encoded;
}

export function totp(secret: Buffer, counter: bigint, digits: number) {
  const input = Buffer.alloc(8);
  input.writeBigUInt64BE(counter);
  const digest = createHmac('sha1', secret).update(input).digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const value = (digest.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(value).padStart(digits, '0');
}

export function matchTotp(
  code: string,
  secret: Buffer,
  {
    now,
    periodSeconds,
    digits,
    lastCounter,
  }: {
    now: Date;
    periodSeconds: number;
    digits: number;
    lastCounter: bigint;
  },
  windowSteps: number,
) {
  if (code.length !== digits || !/^\d+$/u.test(code)) return;
  const supplied = Buffer.from(code);
  const current = Math.floor(now.getTime() / 1000 / periodSeconds);
  for (
    let step = current - windowSteps;
    step <= current + windowSteps;
    step++
  ) {
    const counter = BigInt(step);
    if (counter <= lastCounter || counter < 0n) continue;
    if (timingSafeEqual(supplied, Buffer.from(totp(secret, counter, digits))))
      return counter;
  }
}
