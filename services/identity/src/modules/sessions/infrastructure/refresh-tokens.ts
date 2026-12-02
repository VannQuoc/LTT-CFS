import { createHash, randomBytes } from 'node:crypto';

export const refreshTokens = {
  create: () => randomBytes(32).toString('base64url'),
  hash: (token: string) => createHash('sha256').update(token).digest(),
};
