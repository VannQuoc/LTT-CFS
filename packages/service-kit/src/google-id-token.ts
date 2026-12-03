import { createPublicKey, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { z } from 'zod';
import { decodeJwtPart, parseJwtPart } from './jwt-encoding.js';

const compact = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/u;
const header = z.strictObject({
  alg: z.literal('RS256'),
  kid: z.string().min(1),
  typ: z.literal('JWT').optional(),
});
const claims = z.object({
  iss: z.string(),
  aud: z.string(),
  azp: z.string().optional(),
  sub: z.string().min(1).max(255),
  email: z.string(),
  email_verified: z.boolean(),
  nonce: z.string(),
  exp: z.int().positive(),
  iat: z.int().nonnegative(),
  nbf: z.int().nonnegative().optional(),
});
const rsa = z.object({
  kty: z.literal('RSA'),
  alg: z.literal('RS256'),
  use: z.literal('sig'),
  kid: z.string().min(1),
  n: z.string().regex(/^[A-Za-z0-9_-]+$/u),
  e: z.string().regex(/^[A-Za-z0-9_-]+$/u),
});
const jwks = z.object({ keys: z.array(z.unknown()) });

export function createGoogleIdTokenVerifier({
  clientId,
  timeoutMs,
  cacheSeconds,
  request = fetch,
  now = Date.now,
}: {
  clientId: string;
  timeoutMs: () => number;
  cacheSeconds: () => number;
  request?: typeof fetch;
  now?: () => number;
}) {
  let cache: { keys: Map<string, KeyObject>; expiresAt: number } | undefined;
  let loading: Promise<Map<string, KeyObject>> | undefined;

  async function loadKeys() {
    const response = await request(
      'https://www.googleapis.com/oauth2/v3/certs',
      {
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
      },
    );
    if (!response.ok) throw new Error('Không tải được khóa công khai Google.');
    const body = jwks.parse(await response.json());
    const keys = new Map<string, KeyObject>();
    for (const raw of body.keys) {
      const parsed = rsa.safeParse(raw);
      if (!parsed.success) continue;
      const { kty, kid, n, e } = parsed.data;
      const key = createPublicKey({ key: { kty, n, e }, format: 'jwk' });
      if ((key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) continue;
      if (keys.has(kid)) throw new Error('Khóa công khai Google bị trùng.');
      keys.set(kid, key);
    }
    const control = response.headers.get('cache-control') ?? '';
    const maxAge = /(?:^|,)\s*max-age=(\d+)/iu.exec(control)?.[1];
    const age = Number(response.headers.get('age') ?? 0);
    const ttl = /(?:^|,)\s*(?:no-store|no-cache)\b/iu.test(control)
      ? 0
      : Math.max(
          0,
          Math.min(
            cacheSeconds(),
            maxAge === undefined ? cacheSeconds() : Number(maxAge) - age,
          ),
        );
    cache = { keys, expiresAt: now() + ttl * 1000 };
    return keys;
  }

  async function keyFor(kid: string) {
    if (cache && cache.expiresAt > now()) {
      const key = cache.keys.get(kid);
      if (key) return key;
    }
    loading ??= loadKeys().finally(() => {
      loading = undefined;
    });
    return (await loading).get(kid);
  }

  return async (token: string) => {
    // Bound compact-JWS decoding before parsing input.
    if (token.length > 8192) return;
    const [, encodedHeader, encodedClaims, encodedSignature] =
      compact.exec(token) ?? [];
    if (!encodedHeader || !encodedClaims || !encodedSignature) return;
    const protectedHeader = header.safeParse(parseJwtPart(encodedHeader));
    const parsed = claims.safeParse(parseJwtPart(encodedClaims));
    const signature = decodeJwtPart(encodedSignature);
    if (!protectedHeader.success || !parsed.success || !signature) return;
    const { iss, aud, azp, exp, iat, nbf } = parsed.data;
    const timestamp = Math.floor(now() / 1000);
    if (
      (iss !== 'https://accounts.google.com' &&
        iss !== 'accounts.google.com') ||
      aud !== clientId ||
      (azp !== undefined && azp !== clientId) ||
      iat > timestamp ||
      exp <= timestamp ||
      exp <= iat ||
      (nbf !== undefined && nbf > timestamp)
    )
      return;

    const key = await keyFor(protectedHeader.data.kid);
    if (
      key &&
      verify(
        'RSA-SHA256',
        Buffer.from(`${encodedHeader}.${encodedClaims}`),
        key,
        signature,
      ) &&
      exp > Math.floor(now() / 1000)
    )
      return parsed.data;
  };
}
