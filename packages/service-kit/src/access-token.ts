import { createHash, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { maxAccessTokenTtlSeconds } from '@ltt/contracts';
import { z } from 'zod';
import type { ServiceTokenKeySource } from './service-token.js';

const accessKid = /^jwt-[0-9a-f]{24}$/u;
const compact = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{86})$/u;
const header = z.strictObject({
  alg: z.literal('EdDSA'),
  typ: z.literal('access+jwt'),
  kid: z.string().regex(accessKid),
});
const claims = z.strictObject({
  iss: z.string(),
  aud: z.string(),
  sub: z.uuid(),
  sid: z.uuid(),
  jti: z.uuid(),
  iat: z.int().nonnegative(),
  exp: z.int().positive(),
});

export function accessTokenPublicJwk(key: KeyObject) {
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ed25519')
    throw new Error('Cần khóa công khai Ed25519.');
  const { x } = key.export({ format: 'jwk' });
  if (!x) throw new Error('Thiếu dữ liệu khóa công khai.');
  const fingerprint = createHash('sha256')
    .update(Buffer.from(x, 'base64url'))
    .digest('hex')
    .slice(0, 24);
  return {
    kid: `jwt-${fingerprint}`,
    kty: 'OKP',
    crv: 'Ed25519',
    alg: 'EdDSA',
    use: 'sig',
    x,
  };
}

function decode(part: string) {
  const bytes = Buffer.from(part, 'base64url');
  if (bytes.toString('base64url') === part) return bytes;
}

function json(part: string): unknown {
  try {
    return JSON.parse(decode(part)?.toString('utf8') ?? '');
  } catch {
    return undefined;
  }
}

export function createAccessTokenVerifier({
  keyFor,
  issuer,
  audience,
  now = Date.now,
}: {
  keyFor: ServiceTokenKeySource;
  issuer: string;
  audience: string;
  now?: () => number;
}) {
  return async (token: string) => {
    if (token.length > 2048) return;
    const [, encodedHeader, encodedClaims, encodedSignature] =
      compact.exec(token) ?? [];
    if (!encodedHeader || !encodedClaims || !encodedSignature) return;
    const parsedHeader = header.safeParse(json(encodedHeader));
    const parsedClaims = claims.safeParse(json(encodedClaims));
    if (!parsedHeader.success || !parsedClaims.success) return;
    const { kid } = parsedHeader.data;
    const { iss, aud, sub, sid, iat, exp } = parsedClaims.data;
    const timestamp = Math.floor(now() / 1000);
    if (
      iss !== issuer ||
      aud !== audience ||
      iat > timestamp ||
      exp <= timestamp ||
      exp <= iat ||
      exp - iat > maxAccessTokenTtlSeconds
    )
      return;

    const signature = decode(encodedSignature);
    if (!signature) return;
    const key = await keyFor(kid);
    if (
      key?.type !== 'public' ||
      key.asymmetricKeyType !== 'ed25519' ||
      accessTokenPublicJwk(key).kid !== kid
    )
      return;
    if (
      !verify(
        null,
        Buffer.from(`${encodedHeader}.${encodedClaims}`),
        key,
        signature,
      )
    )
      return;
    if (exp <= Math.floor(now() / 1000)) return;
    return { userId: sub.toLowerCase(), sessionId: sid.toLowerCase() };
  };
}
