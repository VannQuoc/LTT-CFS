import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { postId } from '@ltt/contracts';
import type { PostPosition } from '../domain/post.js';

const nonceLength = 12;
const tagLength = 16;
const timestampLength = 8;
const positionLength = timestampLength + 16;
const headerLength = nonceLength + tagLength;
const cursorLength = headerLength + positionLength;

function uuidFromBytes(bytes: Buffer) {
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function createCursorCodec(key: Buffer) {
  if (key.length !== 32) throw new Error('Khóa con trỏ phải dài 32 byte.');

  function seal(plain: Buffer, purpose: string) {
    const nonce = randomBytes(nonceLength);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(Buffer.from(purpose));
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
      'base64url',
    );
  }

  function open(cursor: string, purpose: string, length: number) {
    const bytes = Buffer.from(cursor, 'base64url');
    if (bytes.length !== length || bytes.toString('base64url') !== cursor)
      throw new Error('Định dạng con trỏ không hợp lệ.');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      bytes.subarray(0, nonceLength),
      { authTagLength: tagLength },
    );
    decipher.setAAD(Buffer.from(purpose));
    decipher.setAuthTag(bytes.subarray(nonceLength, headerLength));
    return Buffer.concat([
      decipher.update(bytes.subarray(headerLength)),
      decipher.final(),
    ]);
  }

  const codec = {
    encode(position: PostPosition | undefined, purpose: string): string | null {
      if (!position) return null;
      const plain = Buffer.alloc(positionLength);
      plain.writeBigInt64BE(BigInt(Date.parse(position.createdAt)));
      Buffer.from(position.id.replaceAll('-', ''), 'hex').copy(
        plain,
        timestampLength,
      );

      return seal(plain, purpose);
    },
    decode(
      cursor: string | undefined,
      purpose: string,
    ): PostPosition | null | undefined {
      if (cursor === undefined) return undefined;
      try {
        const plain = open(cursor, purpose, cursorLength);

        const ms = Number(plain.readBigInt64BE());
        if (!Number.isSafeInteger(ms)) return null;
        const createdAt = new Date(ms).toISOString();
        if (Date.parse(createdAt) !== ms) return null;

        const id = uuidFromBytes(plain.subarray(timestampLength));
        return postId.safeParse(id).success ? { createdAt, id } : null;
      } catch {
        return null;
      }
    },
  };

  return codec;
}
