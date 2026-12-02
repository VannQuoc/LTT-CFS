import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { recordChangedEvent } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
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
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    const options = {
      ...(await p0Fixture(cleanup, serviceName, migrations)),
      WATCH_RETRY_MS: 100,
      CONSUMER_MAX_DELIVER: 3,
      CONSUMER_RETRY_MS: 100,
      OUTBOX_POLL_MS: 100,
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
    const invalidEventId = randomUUID();
    await db.execute(sql`
      INSERT INTO outbox (event_id, subject, envelope, trace)
      VALUES (${invalidEventId}, ${recordChangedEvent(serviceName)}, '{}'::jsonb, '{}'::jsonb)
    `);
    const stagedId = randomUUID();
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        INSERT INTO records (id, label, version) VALUES (${stagedId}, 'staged', 1)
      `);
      await enqueue(tx, {
        subject: recordChangedEvent(serviceName),
        envelope: {
          event_id: randomUUID(),
          entity_id: stagedId,
          version: 1,
          payload: { label: 'staged' },
        },
        trace: {},
      });
      // Give the running relay time to poll while the write is uncommitted.
      await delay(options.OUTBOX_POLL_MS * 2);
      expect((await manager.streams.info('EVENTS')).state.messages).toBe(0);
    });
    await vi.waitFor(async () => {
      expect((await manager.streams.info('EVENTS')).state.messages).toBe(1);
      expect(
        await db.execute(
          sql`SELECT label, version FROM record_projection WHERE id = ${stagedId}`,
        ),
      ).toEqual([{ label: 'staged', version: 1 }]);
      expect(
        await db.execute(sql`
          SELECT published_at IS NULL AND retry_after IS NOT NULL AS pending
          FROM outbox WHERE event_id = ${invalidEventId}
        `),
      ).toEqual([{ pending: true }]);
    });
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
    // A new version with the same event ID isolates inbox deduplication
    // from the projection's version check and JetStream deduplication.
    await bus.publish(
      subject,
      JSON.stringify({
        ...outbox[0]?.envelope,
        version: 3,
        payload: { label: 'trùng' },
      }),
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
      ).toEqual([{ count: 4 }]);
      const info = await manager.consumers.info('EVENTS', consumerName);
      expect(info.num_ack_pending).toBe(0);
      expect(info.num_pending).toBe(0);
    });
    expect(await projection()).toEqual([{ label: 'mới', version: 2 }]);
  }, 180_000);
}
