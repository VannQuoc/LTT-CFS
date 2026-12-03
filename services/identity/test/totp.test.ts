import { expect, it } from 'vitest';
import {
  base32,
  matchTotp,
  totp,
} from '../src/modules/mfa/infrastructure/totp.js';

const key = Buffer.from('12345678901234567890');

it('khớp Base32 và vector SHA-1 của RFC 6238', () => {
  expect(base32(key)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  expect(totp(key, 1n, 8)).toBe('94287082');
  expect(totp(key, BigInt(Math.floor(20_000_000_000 / 30)), 8)).toBe(
    '65353130',
  );
});

it('chấp nhận lệch một bước và từ chối TOTP đã dùng hoặc ngoài cửa sổ', () => {
  const period = {
    now: new Date(60_000),
    digits: 6,
    periodSeconds: 30,
    lastCounter: -1n,
  };
  expect(matchTotp(totp(key, 1n, 6), key, period, 1)).toBe(1n);
  expect(matchTotp(totp(key, 0n, 6), key, period, 1)).toBeUndefined();
  expect(
    matchTotp(totp(key, 1n, 6), key, { ...period, lastCounter: 1n }, 1),
  ).toBeUndefined();
});
