import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
    const migration = await readFile(
      new URL('../../src/db/migrations/0000_settings.sql', import.meta.url),
      'utf8',
    );
    const options = {
      ...(await p0Fixture(cleanup, 'settings', migration)),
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
    await vi.waitFor(async () => {
      expect((await manager.streams.info('EVENTS')).state.messages).toBe(3);
      const rows = await db.execute(
        sql`SELECT kv_synced_version FROM config_values`,
      );
      expect(rows).toEqual([{ kv_synced_version: 3 }]);
    });
  }, 180_000);
}
