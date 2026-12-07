import { randomUUID } from 'node:crypto';
import { communityAccountPermissionsChanged } from '@ltt/contracts';
import { createEventPublisher, createNatsConnector } from '@ltt/service-kit';
import { portOf, startNats } from '@ltt/testing';
import { expect, it, vi } from 'vitest';
import {
  createPermissionCache,
  subscribePermissionChanges,
} from '../../src/permission-cache.js';

it('sự kiện JetStream xoá quyền quản lý tại mọi Gateway đang nghe', async () => {
  await using cleanup = new AsyncDisposableStack();
  const nats = await startNats();
  cleanup.defer(async () => {
    await nats.stop();
  });
  const open = createNatsConnector({
    NATS_URL: 'nats://' + portOf(nats, 4222),
    NATS_CREDS: undefined,
    STARTUP_TIMEOUT_MS: 3000,
  });
  const publisher = await open(false);
  cleanup.defer(() => publisher.close());
  const created = await publisher.request(
    '$JS.API.STREAM.CREATE.ACCOUNT_PERMISSIONS',
    JSON.stringify({
      name: 'ACCOUNT_PERMISSIONS',
      subjects: ['evt.' + communityAccountPermissionsChanged],
      storage: 'memory',
    }),
  );
  expect(created.json()).not.toHaveProperty('error');
  const failed = vi.fn();
  let manager: { role: 'editor'; displayName: string } | null = {
    role: 'editor',
    displayName: 'Trang CLB',
  };
  const call = vi.fn(async () => Response.json({ manager }));
  const userId = randomUUID();
  const accountId = randomUUID();
  const requestId = randomUUID();
  const gateways = await Promise.all(
    [1, 2].map(async () => {
      const connection = await open(false);
      cleanup.defer(() => connection.close());
      const cache = createPermissionCache({
        call,
        ttlMs: () => 5000,
        maxEntries: () => 10,
      });
      await subscribePermissionChanges(connection, cache, failed);
      expect(await cache.manager(userId, accountId, requestId)).toMatchObject({
        role: 'editor',
      });
      return { cache, connection };
    }),
  );
  manager = null;
  await createEventPublisher(
    publisher,
    3000,
  )({
    subject: communityAccountPermissionsChanged,
    envelope: {
      event_id: randomUUID(),
      entity_id: accountId,
      version: 1,
      payload: { userId, accountId },
    },
    trace: {},
  });
  for (const { cache, connection } of gateways) {
    await connection.flush();
    expect(await cache.manager(userId, accountId, requestId)).toBeNull();
  }
  expect(call).toHaveBeenCalledTimes(4);
  expect(failed).not.toHaveBeenCalled();
}, 120_000);
