import { generateKeyPairSync } from 'node:crypto';
import { portOf, startNats } from '@ltt/testing';
import { Kvm } from '@nats-io/kv';
import { connect } from '@nats-io/transport-node';
import { expect, it } from 'vitest';
import { openNatsServiceTokenKeys } from '../../src/nats-service-keys.js';
import {
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '../../src/service-token.js';

function generate() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const token = createServiceTokenSigner(
    'gateway',
    privateKey.export({ type: 'pkcs8', format: 'pem' }),
    () => 1000,
  )('settings');
  const { kid } = JSON.parse(
    Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('utf8'),
  ) as { kid: string };
  return {
    token,
    jwk: {
      ...publicKey.export({ format: 'jwk' }),
      kid,
      alg: 'EdDSA',
      use: 'sig',
    },
  };
}

it('đọc JWKS từ NATS KV, nhận hai khóa khi xoay và từ chối khóa đã gỡ', async () => {
  const nats = await startNats();
  const nc = await connect({ servers: portOf(nats, 4222) }).catch(
    async (error: unknown) => {
      await nats.stop();
      throw error;
    },
  );
  try {
    const keys = await new Kvm(nc).create('keys');
    const validate = createServiceTokenVerifier(
      'settings',
      await openNatsServiceTokenKeys(nc),
      () => 1000,
    );
    const route = {
      method: 'PUT',
      path: '/internal/v1/admin/settings/platform/values/:key',
    } as const;
    const old = generate();
    const next = generate();
    const publish = (...items: (typeof old.jwk)[]) =>
      keys.put('signing', JSON.stringify({ keys: items }));
    await expect(validate(old.token, route)).resolves.toBeUndefined();
    await publish(old.jwk);
    await expect(validate(old.token, route)).resolves.toBe('gateway');
    await expect(validate(next.token, route)).resolves.toBeUndefined();

    await publish(old.jwk, next.jwk);
    await expect(validate(old.token, route)).resolves.toBe('gateway');
    await expect(validate(next.token, route)).resolves.toBe('gateway');

    await publish(next.jwk);
    await expect(validate(old.token, route)).resolves.toBeUndefined();
    await expect(validate(next.token, route)).resolves.toBe('gateway');
    await publish(next.jwk, next.jwk);
    await expect(validate(next.token, route)).resolves.toBeUndefined();
    await keys.put('signing', '{');
    await expect(validate(next.token, route)).resolves.toBeUndefined();
    await keys.delete('signing');
    await expect(validate(next.token, route)).resolves.toBeUndefined();
  } finally {
    await nc.close();
    await nats.stop();
  }
}, 120_000);
