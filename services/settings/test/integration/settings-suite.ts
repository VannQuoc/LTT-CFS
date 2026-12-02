import { randomUUID } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DatabaseFactory } from '@ltt/db-kit';
import {
  createLogger,
  createServiceApp,
  NatsSettingsTransport,
  SettingsClient,
} from '@ltt/service-kit';
import { p0Fixture } from '@ltt/testing';
import { jetstreamManager } from '@nats-io/jetstream';
import { Kvm } from '@nats-io/kv';
import { connect } from '@nats-io/transport-node';
import { expect, it, vi } from 'vitest';
import { createSettingsService } from '../../src/app.module.js';

export function settingsIntegration(openDatabase: DatabaseFactory) {
  it('đồng bộ cấu hình trong 2 giây, phát sự kiện và quay lại bằng phiên bản mới', async () => {
    await using cleanup = new AsyncDisposableStack();
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    const options = {
      ...(await p0Fixture(cleanup, 'settings', migrations)),
      OPERATOR_ID: randomUUID(),
      SETTINGS_RECONCILE_MS: 60_000,
    };
    const forbidden = openDatabase(options.forbiddenDatabaseOptions);
    try {
      await expect(forbidden.execute(sql`SELECT 1`)).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await forbidden.close();
    }
    const database = openDatabase(options.databaseOptions);
    // The test owns the pool. The application still closes consumers and Redis/NATS.
    cleanup.defer(() => database.close());
    const db = {
      execute: database.execute.bind(database),
      transaction: database.transaction.bind(database),
      listen: database.listen.bind(database),
      close: async () => {},
    };

    const nc = await connect({ servers: options.NATS_URL });
    cleanup.defer(() => nc.close());
    const manager = await jetstreamManager(nc);
    await manager.streams.add({ name: 'EVENTS', subjects: ['evt.>'] });
    const kv = new Kvm(nc);
    await kv.create('cfg');
    await kv.create('feat');

    const logger = createLogger('silent');
    const app = await createServiceApp(
      createSettingsService(options, db, logger),
      logger,
    );
    cleanup.defer(() => app.close());
    const client = new SettingsClient(
      new NatsSettingsTransport(
        () => connect({ servers: options.NATS_URL, reconnect: false }),
        100,
      ),
      { reader: 'web', appEnv: 'dev' },
    );
    cleanup.defer(() => client.stop());
    await client.start();
    expect((await app.server.inject('/health/ready')).statusCode).toBe(200);
    expect(client.get('ops.maintenance.banner')).toBe('');

    const url = '/internal/v1/settings/platform/ops.maintenance.banner';
    const authorization = `Bearer ${options.OPERATOR_TOKEN}`;
    const put = async (
      payload: object,
      expectedVersion: number,
      value: string,
    ) => {
      const start = performance.now();
      const res = await app.server.inject({
        method: 'PUT',
        url,
        payload,
        headers: { authorization, 'if-match': `"${expectedVersion}"` },
      });
      expect(res.statusCode).toBe(200);
      expect(res.headers.etag).toBe(`"${expectedVersion + 1}"`);
      await vi.waitFor(
        () => expect(client.get('ops.maintenance.banner')).toBe(value),
        { timeout: 2000 },
      );
      expect(performance.now() - start).toBeLessThanOrEqual(2000);
    };
    await put({ action: 'set', value: 'lần đầu' }, 0, 'lần đầu');
    await put({ action: 'set', value: 'lần hai' }, 1, 'lần hai');
    await put(
      { action: 'rollback', version: 1, reason: 'khôi phục' },
      2,
      'lần đầu',
    );
    const conflict = await app.server.inject({
      method: 'PUT',
      url,
      payload: { action: 'delete' },
      headers: { authorization, 'if-match': '"2"' },
    });
    expect(conflict.statusCode).toBe(412);

    const history = await app.server.inject({
      url: `${url}/history`,
      headers: { authorization },
    });
    expect(history.statusCode).toBe(200);
    expect(history.json()).toMatchObject([
      {
        version: 3,
        override: { value: 'lần đầu' },
        reason: 'khôi phục',
        changedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/u),
      },
      { version: 2, override: { value: 'lần hai' } },
      { version: 1, override: { value: 'lần đầu' } },
    ]);
    const nextPage = await app.server.inject({
      url: `${url}/history?before=3&limit=1`,
      headers: { authorization },
    });
    expect(nextPage.statusCode).toBe(200);
    expect(nextPage.json()).toMatchObject([
      { version: 2, override: { value: 'lần hai' } },
    ]);
    await vi.waitFor(async () => {
      expect((await manager.streams.info('EVENTS')).state.messages).toBe(3);
      const rows = await db.execute(
        sql`SELECT kv_synced_version FROM config_values`,
      );
      expect(rows).toEqual([{ kv_synced_version: 3 }]);
    });

    // Each edit works with the defaults, but their combination must never commit.
    const editThreshold = (key: string, value: number) =>
      app.server.inject({
        method: 'PUT',
        url: `/internal/v1/settings/platform/media.scanner.${key}Threshold`,
        payload: { action: 'set', value, reason: 'kiểm tra', confirmed: true },
        headers: { authorization, 'if-match': '"0"' },
      });
    const edits = await Promise.all([
      editThreshold('sensitive', 0.8),
      editThreshold('restricted', 0.75),
    ]);
    expect(edits.map((res) => res.statusCode).sort()).toEqual([200, 400]);
    expect(edits.find((res) => res.statusCode === 400)?.json()).toEqual({
      code: 'invalid_value',
    });
    for (const table of ['config_values', 'settings_history'] as const) {
      expect(
        await db.execute(sql`
          SELECT count(*)::int AS count FROM ${sql.identifier(table)}
          WHERE key LIKE 'media.scanner.%Threshold'
        `),
      ).toEqual([{ count: 1 }]);
    }
  }, 180_000);
}
