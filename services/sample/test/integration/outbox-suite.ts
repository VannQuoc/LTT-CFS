import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { recordChangedEvent } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DatabaseFactory } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { p0Fixture } from '@ltt/testing';
import { AckPolicy, jetstream, jetstreamManager } from '@nats-io/jetstream';
import { connect } from '@nats-io/transport-node';
import { expect, it, vi } from 'vitest';
import {
  consumerName,
  createSampleService,
  serviceName,
} from '../../src/app.module.js';

export function outboxIntegration(openDatabase: DatabaseFactory) {
  it('relay phát sau ghi DB và consumer bỏ qua cả event trùng lẫn phiên bản cũ', async () => {
    await using cleanup = new AsyncDisposableStack();
    const options = {
      ...(await p0Fixture(cleanup)),
      WATCH_RETRY_MS: 100,
      CONSUMER_MAX_DELIVER: 3,
      CONSUMER_RETRY_MS: 100,
    };
    const database = openDatabase({
      connectionString: options.DATABASE_URL,
      maxConnections: options.DB_POOL_MAX,
      timeoutMs: options.STARTUP_TIMEOUT_MS,
    });
    cleanup.defer(() => database.close());
    const db = {
      execute: database.execute.bind(database),
      transaction: database.transaction.bind(database),
      listen: database.listen.bind(database),
      close: async () => {},
    };
    const migration = await readFile(
      new URL('../../src/db/migrations/0000_records.sql', import.meta.url),
      'utf8',
    );
    await db.execute(sql.raw(migration));

    const nc = await connect({ servers: options.NATS_URL });
    cleanup.defer(() => nc.close());
    const manager = await jetstreamManager(nc);
    const subject = `evt.${recordChangedEvent(serviceName)}`;
    await manager.streams.add({ name: 'EVENTS', subjects: ['evt.>'] });
    await manager.streams.add({ name: 'DEAD_LETTERS', subjects: ['dlq.>'] });
    await manager.consumers.add('EVENTS', {
      durable_name: consumerName,
      filter_subject: subject,
      ack_policy: AckPolicy.Explicit,
      max_deliver: -1,
    });

    const logger = createLogger('silent');
    const app = await createServiceApp(
      createSampleService(options, db, logger),
      logger,
    );
    cleanup.defer(() => app.close());
    expect((await app.server.inject('/health/ready')).statusCode).toBe(200);
    const id = randomUUID();
    const requestId = randomUUID();
    for (const label of ['đầu', 'mới']) {
      const response = await app.server.inject({
        method: 'PUT',
        url: `/internal/v1/records/${id}`,
        payload: { label },
        headers: {
          authorization: `Bearer ${options.OPERATOR_TOKEN}`,
          'x-request-id': requestId,
        },
      });
      expect(response.statusCode).toBe(200);
    }

    const projection = () =>
      db.execute(
        sql`SELECT label, version FROM record_projection WHERE id = ${id}`,
      );
    await vi.waitFor(async () =>
      expect(await projection()).toEqual([{ label: 'mới', version: 2 }]),
    );
    const outbox = await db.execute<{ envelope: object; trace: object }>(sql`
      SELECT envelope, trace FROM outbox WHERE (envelope->>'version')::int = 2
    `);
    expect(outbox[0]?.trace).toMatchObject({ request_id: requestId });
    const bus = jetstream(nc);
    // Bypasses JetStream's message-ID deduplication to exercise the DB inbox.
    await bus.publish(
      subject,
      JSON.stringify({ ...outbox[0]?.envelope, payload: { label: 'trùng' } }),
    );
    await bus.publish(
      subject,
      JSON.stringify({
        event_id: randomUUID(),
        entity_id: id,
        version: 1,
        payload: { label: 'cũ đến trễ' },
      }),
    );

    await vi.waitFor(async () => {
      expect(
        await db.execute(sql`SELECT count(*)::int AS count FROM inbox`),
      ).toEqual([{ count: 3 }]);
      const info = await manager.consumers.info('EVENTS', consumerName);
      expect(info.num_ack_pending).toBe(0);
      expect(info.num_pending).toBe(0);
    });
    expect(await projection()).toEqual([{ label: 'mới', version: 2 }]);
  }, 180_000);
}
