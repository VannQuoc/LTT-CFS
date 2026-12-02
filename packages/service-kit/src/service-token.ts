import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { internalRoutes } from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import { z } from 'zod';

// Plan 3 §4.2 fixes the lifetime of service credentials at 60 seconds.
const lifetime = 60;
const serviceName = /^[a-z][a-z0-9-]*$/u;
const subject = /^service:([a-z][a-z0-9-]*)$/u;
const header = z.strictObject({
  alg: z.literal('EdDSA'),
  typ: z.literal('service+jwt'),
  kid: z.string().regex(/^[a-z][a-z0-9-]*-[0-9a-f]{24}$/u),
});
const claims = z.strictObject({
  sub: z.string().regex(subject),
  aud: z.string().regex(serviceName),
  iat: z.int().nonnegative(),
  exp: z.int().positive(),
});
const compactToken =
  /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{86})$/u;

export type ServiceTokenKeySource = (
  kid: string,
) => Promise<KeyObject | undefined>;

// Match the public key IDs published by ops/scripts/bootstrap-keys.py.
function keyId(service: string, publicKey: KeyObject) {
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return `${service}-${createHash('sha256').update(raw).digest('hex').slice(0, 24)}`;
}

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decode(part: string): unknown {
  try {
    const bytes = Buffer.from(part, 'base64url');
    if (bytes.toString('base64url') === part)
      return JSON.parse(bytes.toString('utf8'));
  } catch {
    return undefined;
  }
}

export function createServiceTokenSigner(
  service: string,
  privateKeyPem: string,
  now = Date.now,
) {
  if (!serviceName.test(service)) throw new Error('Tên service không hợp lệ');
  const privateKey = createPrivateKey(privateKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519')
    throw new Error('Cần khóa riêng Ed25519');
  const kid = keyId(service, createPublicKey(privateKey));
  const protectedHeader = encode({ alg: 'EdDSA', typ: 'service+jwt', kid });
  return (target: string) => {
    if (!serviceName.test(target))
      throw new Error('Tên service đích không hợp lệ');
    const iat = Math.floor(now() / 1000);
    const payload = encode({
      sub: `service:${service}`,
      aud: target,
      iat,
      exp: iat + lifetime,
    });
    const input = `${protectedHeader}.${payload}`;
    return `${input}.${sign(null, Buffer.from(input), privateKey).toString('base64url')}`;
  };
}

// Handlers supply their registered route template or exact NATS request subject.
export function createServiceTokenVerifier(
  target: string,
  publicKeyFor: ServiceTokenKeySource,
  now = Date.now,
) {
  if (!serviceName.test(target))
    throw new Error('Tên service đích không hợp lệ');
  return async (token: string, route: InternalRoute) => {
    if (token.length > 2048) return;
    const match = compactToken.exec(token);
    const [, encodedHeader, encodedClaims, encodedSignature] = match ?? [];
    if (!encodedHeader || !encodedClaims || !encodedSignature) return;
    const parsedHeader = header.safeParse(decode(encodedHeader));
    const parsedClaims = claims.safeParse(decode(encodedClaims));
    if (!parsedHeader.success || !parsedClaims.success) return;
    const { kid } = parsedHeader.data;
    const { aud, sub, iat, exp } = parsedClaims.data;
    const timestamp = Math.floor(now() / 1000);
    if (
      aud !== target ||
      iat > timestamp ||
      exp <= timestamp ||
      exp - iat !== lifetime
    )
      return;
    const caller = sub.slice('service:'.length);
    if (!internalRoutes.allows(target, route, caller)) return;
    const signature = Buffer.from(encodedSignature, 'base64url');
    if (signature.toString('base64url') !== encodedSignature) return;

    const key = await publicKeyFor(kid);
    if (
      key?.type !== 'public' ||
      key.asymmetricKeyType !== 'ed25519' ||
      keyId(caller, key) !== kid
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
    return caller;
  };
}
