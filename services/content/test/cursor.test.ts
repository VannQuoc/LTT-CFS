import { createCipheriv } from 'node:crypto';
import { expect, it } from 'vitest';
import { createCursorCodec } from '../src/modules/posts/http/cursor.js';

const key = Buffer.alloc(32, 1);
const codec = createCursorCodec(key);
const purpose = 'feed.v1';
const position = {
  id: '01900000-0000-7000-8000-000000000021',
  createdAt: '2026-12-03T09:47:31.123Z',
};

it('mã hóa vị trí thành 70 ký tự base64url và giải mã đủ mili giây', () => {
  const cursor = codec.encode(position, purpose)!;
  expect(cursor).toMatch(/^[A-Za-z0-9_-]{70}$/u);
  expect(codec.decode(cursor, purpose)).toEqual(position);
  expect(codec.encode(undefined, purpose)).toBeNull();
  expect(codec.decode(undefined, purpose)).toBeUndefined();
  expect(() => createCursorCodec(Buffer.alloc(31))).toThrow('32 byte');
});

it('dùng nonce mới và che định danh, thời điểm của vị trí', () => {
  const cursor = codec.encode(position, purpose)!;
  const idHex = position.id.replaceAll('-', '');
  expect(codec.encode(position, purpose)).not.toBe(cursor);
  expect(cursor).not.toContain(position.id);
  expect(cursor).not.toContain(position.createdAt);
  expect(cursor).not.toContain(idHex);
  expect(cursor).not.toContain(Buffer.from(idHex, 'hex').toString('base64url'));
  expect(
    createCursorCodec(Buffer.alloc(32, 2)).decode(cursor, purpose),
  ).toBeNull();
});

it('ràng buộc con trỏ với danh sách và trạng thái quản trị', () => {
  expect(
    codec.decode(codec.encode(position, purpose)!, 'admin-posts.v1:all'),
  ).toBeNull();
  const hidden = codec.encode(position, 'admin-posts.v1:hidden')!;
  expect(codec.decode(hidden, 'admin-posts.v1:hidden')).toEqual(position);
  expect(codec.decode(hidden, 'admin-posts.v1:visible')).toBeNull();
});

it('từ chối thay đổi ở mọi vị trí, con trỏ bị cắt và base64url không chuẩn', () => {
  const cursor = codec.encode(position, purpose)!;
  for (let i = 0; i < cursor.length; i += 1) {
    const flipped = cursor[i] === 'A' ? 'Q' : 'A';
    const tampered = cursor.slice(0, i) + flipped + cursor.slice(i + 1);
    expect(codec.decode(tampered, purpose)).toBeNull();
  }
  expect(codec.decode(cursor.slice(0, -1), purpose)).toBeNull();
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const alias =
    cursor.slice(0, -1) + alphabet[alphabet.indexOf(cursor.at(-1)!) + 1];
  expect(Buffer.from(alias, 'base64url')).toEqual(
    Buffer.from(cursor, 'base64url'),
  );
  expect(codec.decode(alias, purpose)).toBeNull();
});

it.each([
  [
    'UUID v4',
    'd6db6bd2-5d19-4b82-a123-092ae3028a14',
    BigInt(Date.parse(position.createdAt)),
  ],
  ['thời điểm vượt miền Date', position.id, 8_640_000_000_000_001n],
  [
    'thời điểm vượt miền số nguyên an toàn',
    position.id,
    9_007_199_254_740_993n,
  ],
])('từ chối bản mã xác thực có %s', (_label, id, ms) => {
  const nonce = Buffer.alloc(12);
  const plain = Buffer.alloc(24);
  plain.writeBigInt64BE(ms);
  Buffer.from(id.replaceAll('-', ''), 'hex').copy(plain, 8);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(purpose));
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  const cursor = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
  expect(codec.decode(cursor.toString('base64url'), purpose)).toBeNull();
});
