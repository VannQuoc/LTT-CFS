import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { RefreshCipher } from '../application/sessions.js';

const nonceBytes = 12;
const tagBytes = 16;

export function createRefreshCipher(key: Buffer): RefreshCipher {
  if (key.length !== 32) throw new Error('Cần khóa AES-256 cho refresh token.');
  const secret = Buffer.from(key);

  return {
    seal(token, sessionId) {
      const nonce = randomBytes(nonceBytes);
      const cipher = createCipheriv('aes-256-gcm', secret, nonce);
      cipher.setAAD(Buffer.from(sessionId));
      const ciphertext = Buffer.concat([
        cipher.update(token, 'utf8'),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
    },
    open(sealed, sessionId) {
      const nonce = sealed.subarray(0, nonceBytes);
      const tag = sealed.subarray(nonceBytes, nonceBytes + tagBytes);
      const decipher = createDecipheriv('aes-256-gcm', secret, nonce, {
        authTagLength: tagBytes,
      });
      decipher.setAAD(Buffer.from(sessionId));
      decipher.setAuthTag(tag);
      return Buffer.concat([
        decipher.update(sealed.subarray(nonceBytes + tagBytes)),
        decipher.final(),
      ]).toString('utf8');
    },
  };
}
