import { createPublicKey } from 'node:crypto';
import { Kvm } from '@nats-io/kv';
import type { NatsConnection } from '@nats-io/transport-node';
import { maxAccessTokenTtlSeconds } from '@ltt/contracts';
import { z } from 'zod';
import { accessTokenPublicJwk } from './access-token.js';
import type { ServiceTokenKeySource } from './service-token.js';
import type { KeyObject } from 'node:crypto';

const keySet = z.object({
  keys: z.array(z.object({ kid: z.string() }).passthrough()),
});
const publicKey = z.strictObject({
  kid: z.string(),
  kty: z.literal('OKP'),
  crv: z.literal('Ed25519'),
  alg: z.literal('EdDSA'),
  use: z.literal('sig'),
  x: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
});

export async function openNatsServiceTokenKeys(
  nc: NatsConnection,
): Promise<ServiceTokenKeySource> {
  const bucket = await new Kvm(nc).open('keys', { allow_direct: true });
  return async (kid) => {
    // Read the current published set so key removal takes effect on the next check.
    const entry = await bucket.get('signing');
    if (entry?.operation !== 'PUT') return;
    try {
      const set = keySet.parse(entry.json());
      const matches = set.keys.filter((key) => key.kid === kid);
      if (matches.length !== 1) return;
      const jwk = publicKey.parse(matches[0]);
      if (Buffer.from(jwk.x, 'base64url').toString('base64url') !== jwk.x)
        return;
      return createPublicKey({ key: jwk, format: 'jwk' });
    } catch {
      return undefined;
    }
  };
}

// Use only on the operator connection. Application connections read signing.
export async function openNatsAccessKeyPublisher(
  nc: NatsConnection,
  now = Date.now,
) {
  const bucket = await new Kvm(nc).open('keys', { allow_direct: true });

  async function edit(
    change: (
      keys: z.infer<typeof keySet>['keys'],
    ) => z.infer<typeof keySet>['keys'],
  ) {
    const entry = await bucket.get('signing');
    if (entry?.operation !== 'PUT') throw new Error('Thiếu JWKS khởi tạo.');
    const { keys } = keySet.parse(entry.json());
    if (new Set(keys.map(({ kid }) => kid)).size !== keys.length)
      throw new Error('JWKS có kid trùng.');
    const next = change(keys);
    if (next !== keys)
      await bucket.update(
        'signing',
        JSON.stringify({ keys: next }),
        entry.revision,
      );
  }

  return {
    async publish(publicEd25519Key: KeyObject) {
      const jwk = accessTokenPublicJwk(publicEd25519Key);
      await edit((keys) => {
        const current = keys.find(({ kid }) => kid === jwk.kid);
        if (!current) return [...keys, jwk];
        if (publicKey.parse(current).x !== jwk.x)
          throw new Error('kid không khớp khóa công khai.');
        return keys;
      });
      return jwk.kid;
    },
    async retire(
      previousKid: string,
      currentKey: KeyObject,
      lastSignedAtMs: number,
    ) {
      const current = accessTokenPublicJwk(currentKey);
      if (
        !/^jwt-[0-9a-f]{24}$/u.test(previousKid) ||
        previousKid === current.kid ||
        !Number.isSafeInteger(lastSignedAtMs) ||
        lastSignedAtMs < 0 ||
        now() - lastSignedAtMs < maxAccessTokenTtlSeconds * 1000
      )
        throw new Error('Khóa cũ chưa đủ điều kiện gỡ.');
      await edit((keys) => {
        const installed = keys.find(({ kid }) => kid === current.kid);
        if (publicKey.parse(installed).x !== current.x)
          throw new Error('Khóa hiện hành chưa được công bố.');
        if (!keys.some(({ kid }) => kid === previousKid)) return keys;
        return keys.filter(({ kid }) => kid !== previousKid);
      });
    },
  };
}
