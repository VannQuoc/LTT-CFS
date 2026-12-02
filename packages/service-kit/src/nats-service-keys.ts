import { createPublicKey } from 'node:crypto';
import { Kvm } from '@nats-io/kv';
import type { NatsConnection } from '@nats-io/transport-node';
import { z } from 'zod';
import type { ServiceTokenKeySource } from './service-token.js';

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
