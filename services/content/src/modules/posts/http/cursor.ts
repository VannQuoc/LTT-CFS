import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { postId } from '@ltt/contracts';
import type { PostPosition } from '../domain/post.js';

const nonceLength = 12;
const tagLength = 16;
const timestampLength = 8;
const positionLength = timestampLength + 16;
const headerLength = nonceLength + tagLength;

export function createCursorCodec(key: Buffer) {
  if (key.length !== 32) throw new Error('Khóa con trỏ phải dài 32 byte.');

  return {
    encode(position: PostPosition | undefined, purpose: string): string | null {
      if (!position) return null;
      const plain = Buffer.alloc(positionLength);
      plain.writeBigInt64BE(BigInt(Date.parse(position.createdAt)));
      Buffer.from(position.id.replaceAll('-', ''), 'hex').copy(
        plain,
        timestampLength,
      );

      const nonce = randomBytes(nonceLength);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(purpose));
      const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
      return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString(
        'base64url',
      );
    },
    decode(
      cursor: string | undefined,
      purpose: string,
    ): PostPosition | null | undefined {
      if (cursor === undefined) return undefined;
      try {
        const bytes = Buffer.from(cursor, 'base64url');
        if (
          bytes.length !== headerLength + positionLength ||
          bytes.toString('base64url') !== cursor
        )
          return null;

        const decipher = createDecipheriv(
          'aes-256-gcm',
          key,
          bytes.subarray(0, nonceLength),
          { authTagLength: tagLength },
        );
        decipher.setAAD(Buffer.from(purpose));
        decipher.setAuthTag(bytes.subarray(nonceLength, headerLength));
        const plain = Buffer.concat([
          decipher.update(bytes.subarray(headerLength)),
          decipher.final(),
        ]);

        const ms = Number(plain.readBigInt64BE());
        if (!Number.isSafeInteger(ms)) return null;
        const createdAt = new Date(ms).toISOString();
        if (Date.parse(createdAt) !== ms) return null;

        const uuid = plain.subarray(timestampLength).toString('hex');
        const id = `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}`;
        return postId.safeParse(id).success ? { createdAt, id } : null;
      } catch {
        return null;
      }
    },
  };
}
