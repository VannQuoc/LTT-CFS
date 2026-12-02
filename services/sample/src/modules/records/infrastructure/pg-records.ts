import { randomUUID } from 'node:crypto';
import { sampleRecordPayload } from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { captureTrace } from '@ltt/service-kit';
import type { RecordWriter } from '../application/save-record.js';
import type { RecordState } from '../domain/record.js';
import { z } from 'zod';

export class PgRecords implements RecordWriter {
  readonly #database: ServiceDatabase;
  readonly #eventName: string;

  constructor(database: ServiceDatabase, eventName: string) {
    this.#database = database;
    this.#eventName = eventName;
  }

  save(...[id, decide, requestId]: Parameters<RecordWriter['save']>) {
    return this.#database.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`,
      );
      const [previous] = await tx.execute<RecordState>(
        sql`SELECT id, label, version FROM records WHERE id = ${id}`,
      );
      const next = decide(previous);
      await tx.execute(sql`
        INSERT INTO records (id, label, version) VALUES (${id}, ${next.label}, ${next.version})
        ON CONFLICT (id) DO UPDATE SET label = excluded.label, version = excluded.version
      `);
      await enqueue(tx, {
        subject: this.#eventName,
        envelope: {
          event_id: randomUUID(),
          entity_id: id,
          version: next.version,
          payload: { label: next.label },
        },
        trace: captureTrace(requestId),
      });
      return next;
    });
  }

  async project(event: EventEnvelope, consumer: string) {
    const { label } = sampleRecordPayload.parse(event.payload);
    const id = z.uuid().parse(event.entity_id);
    return this.#database.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumer, event.event_id))) return;
      await tx.execute(sql`
        INSERT INTO record_projection (id, label, version) VALUES (${id}, ${label}, ${event.version})
        ON CONFLICT (id) DO UPDATE SET label = excluded.label, version = excluded.version
        WHERE record_projection.version < excluded.version
      `);
    });
  }
}
