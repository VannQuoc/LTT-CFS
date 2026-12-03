import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { identitySessionRevoked } from '@ltt/contracts';
import { portOf, startNats } from '@ltt/testing';
import { AckPolicy, jetstream, jetstreamManager } from '@nats-io/jetstream';
import { Kvm } from '@nats-io/kv';
import { connect } from '@nats-io/transport-node';
import { expect, it, vi } from 'vitest';
import {
  accessTokenPublicJwk,
  createAccessTokenVerifier,
} from '../../src/access-token.js';
import {
  openNatsAccessKeyPublisher,
  openNatsServiceTokenKeys,
} from '../../src/nats-service-keys.js';
import { openNatsSessionRevocations } from '../../src/nats-session-revocations.js';
import { createSessionRevocationIndex } from '../../src/session-revocations.js';

async function withNats(test: (servers: string) => Promise<void>) {
  const server = await startNats();
  try {
    await test(portOf(server, 4222));
  } finally {
    await server.stop();
  }
}

it('xoay JWKS bằng khóa công khai, giữ khóa cũ đủ hạn và giữ khóa dịch vụ', async () => {
  await withNats(async (servers) => {
    const nc = await connect({ servers });
    try {
      const keys = await new Kvm(nc).create('keys');
      const old = generateKeyPairSync('ed25519');
      const next = generateKeyPairSync('ed25519');
      const oldJwk = accessTokenPublicJwk(old.publicKey);
      const serviceJwk = {
        ...accessTokenPublicJwk(generateKeyPairSync('ed25519').publicKey),
        kid: 'settings-0123456789abcdef01234567',
      };
      await keys.put('signing', JSON.stringify({ keys: [serviceJwk, oldJwk] }));
      let clock = 1000;
      const publisher = await openNatsAccessKeyPublisher(nc, () => clock);
      const keyFor = await openNatsServiceTokenKeys(nc);
      const verify = createAccessTokenVerifier({
        keyFor,
        issuer: 'identity',
        audience: 'ltt',
        now: () => clock,
      });
      const userId = randomUUID();
      const sessionId = randomUUID();
      function issue(
        key: typeof old,
        kid: string,
        iat: number,
        audience = 'ltt',
      ) {
        const encode = (value: unknown) =>
          Buffer.from(JSON.stringify(value)).toString('base64url');
        const header = encode({ alg: 'EdDSA', typ: 'access+jwt', kid });
        const claims = encode({
          iss: 'identity',
          aud: audience,
          sub: userId,
          sid: sessionId,
          jti: randomUUID(),
          iat,
          exp: iat + 600,
        });
        const input = `${header}.${claims}`;
        return `${input}.${sign(null, Buffer.from(input), key.privateKey).toString('base64url')}`;
      }
      const oldToken = issue(old, oldJwk.kid, 1);
      const nextKid = await publisher.publish(next.publicKey);
      const nextToken = issue(next, nextKid, 2);
      expect(await publisher.publish(next.publicKey)).toBe(nextKid);
      expect(await verify(oldToken)).toEqual({ userId, sessionId });
      clock = 2000;
      expect(await verify(nextToken)).toEqual({ userId, sessionId });
      expect(await verify(issue(old, nextKid, 1))).toBeUndefined();
      expect(await verify(issue(next, nextKid, 1, 'other'))).toBeUndefined();
      clock = 600_999;
      await expect(
        publisher.retire(oldJwk.kid, next.publicKey, 1000),
      ).rejects.toThrow();
      expect(await verify(oldToken)).toEqual({ userId, sessionId });
      clock = 601_000;
      await expect(
        publisher.retire(oldJwk.kid, next.publicKey, 1000),
      ).resolves.toBeUndefined();
      expect(await keyFor(oldJwk.kid)).toBeUndefined();
      expect(await verify(oldToken)).toBeUndefined();
      expect(await verify(nextToken)).toEqual({ userId, sessionId });
      expect(await keyFor(serviceJwk.kid)).toBeDefined();
    } finally {
      await nc.close();
    }
  });
}, 120_000);

it('Gateway nạp lại snapshot và bắt kịp thu hồi từ consumer bền sau gián đoạn', async () => {
  await withNats(async (servers) => {
    const subject = `evt.${identitySessionRevoked}`;
    const durable = 'gateway-revocations';
    const now = Date.now();
    const event = (entity_id: string, time = now) => ({
      event_id: randomUUID(),
      entity_id,
      version: 1,
      payload: { revokedAt: new Date(time).toISOString() },
    });
    const before = event(randomUUID());
    const offline = event(randomUUID());
    const online = event(randomUUID());

    const gateway = await connect({ servers });
    const publisher = await connect({ servers });
    try {
      const manager = await jetstreamManager(gateway);
      await manager.streams.add({ name: 'EVENTS', subjects: [subject] });
      await manager.consumers.add('EVENTS', {
        durable_name: durable,
        filter_subject: subject,
        ack_policy: AckPolicy.Explicit,
      });
      const publish = (item: typeof before) =>
        jetstream(publisher).publish(subject, JSON.stringify(item), {
          msgID: item.event_id,
        });
      await publish(before);
      const first = await (
        await jetstream(gateway).consumers.get('EVENTS', durable)
      ).next();
      expect(await first?.ackAck()).toBe(true);
      await gateway.close();
      await publish(offline);
      // A redelivery with a different envelope must not shorten an existing revocation.
      await publish(event(before.entity_id, now - 1000));

      const restarted = await connect({ servers });
      try {
        const source = await openNatsSessionRevocations(
          restarted,
          durable,
          2000,
        );
        const index = createSessionRevocationIndex(() => now + 599_500);
        await index.hydrate(async () => {
          await publish(online);
          return {
            items: [{ entity_id: before.entity_id, payload: before.payload }],
            nextCursor: null,
          };
        });
        expect(index.isRevoked(offline.entity_id)).toBe(false);
        const controller = new AbortController();
        const caughtUp = vi.fn();
        const stale = vi.fn();
        const handle = vi.fn(index.handle);
        const worker = source.run({
          signal: controller.signal,
          heartbeatMs: 500,
          handle,
          caughtUp,
          stale,
        });
        const stopped = worker.catch((error: unknown) => error);
        try {
          await vi.waitFor(() => {
            expect(caughtUp).toHaveBeenCalled();
            expect(handle).toHaveBeenCalledTimes(3);
          }, 5000);
          expect(index.isRevoked(before.entity_id)).toBe(true);
          expect(index.isRevoked(offline.entity_id)).toBe(true);
          expect(index.isRevoked(online.entity_id)).toBe(true);
        } finally {
          controller.abort();
          await stopped;
        }
        expect(stale).toHaveBeenCalled();
      } finally {
        await restarted.close();
      }
    } finally {
      await gateway.close();
      await publisher.close();
    }
  });
}, 120_000);
