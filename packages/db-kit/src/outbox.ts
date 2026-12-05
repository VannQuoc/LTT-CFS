import { setTimeout as delay } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import type { DbSession, ServiceDatabase } from './session.js';

type PendingRow = {
  subject: string;
  envelope: unknown;
  trace: unknown;
  event_id: string;
};

export type OutboxRecord = {
  subject: string;
  envelope: { event_id: string };
  trace: object;
};

export async function enqueue<E extends OutboxRecord>(
  session: DbSession,
  event: E,
) {
  await session.execute(sql`
    INSERT INTO outbox (event_id, subject, envelope, trace)
    VALUES (${event.envelope.event_id}, ${event.subject}, ${JSON.stringify(event.envelope)}::jsonb, ${JSON.stringify(event.trace)}::jsonb)
  `);
  await session.execute(sql`SELECT pg_notify('outbox_ready', '')`);
}

export async function recordInbox(
  session: DbSession,
  consumer: string,
  eventId: string,
) {
  const rows = await session.execute(sql`
    INSERT INTO inbox (consumer, event_id) VALUES (${consumer}, ${eventId})
    ON CONFLICT DO NOTHING RETURNING event_id
  `);
  return rows.length > 0;
}

export async function runOutbox<E>(
  database: ServiceDatabase,
  options: {
    signal: AbortSignal;
    batchSize: number;
    pollMs: number;
    decode: (subject: string, envelope: unknown, trace: unknown) => E;
    send: (event: E, transaction: DbSession) => Promise<void>;
    afterPublish?: (transaction: DbSession, event: E) => Promise<void>;
    failed: () => void;
  },
) {
  let wake = new AbortController();
  let unlisten: (() => Promise<void>) | undefined;
  const interrupt = () => wake.abort();
  options.signal.addEventListener('abort', interrupt, { once: true });
  try {
    // Polling remains active if the listener disconnects or misses a signal.
    try {
      unlisten = await database.listen('outbox_ready', interrupt);
    } catch {
      options.failed();
    }
    while (!options.signal.aborted) {
      wake = new AbortController();
      let count = 0;
      try {
        count = await database.transaction(async (session) => {
          const rows = await session.execute<PendingRow>(sql`
            SELECT event_id, subject, envelope, trace FROM outbox
            WHERE published_at IS NULL
              AND (retry_after IS NULL OR retry_after <= now())
            ORDER BY id LIMIT ${options.batchSize} FOR UPDATE SKIP LOCKED
          `);
          for (const row of rows) {
            if (options.signal.aborted) break;
            let event: E;
            try {
              event = options.decode(row.subject, row.envelope, row.trace);
              await options.send(event, session);
            } catch {
              if (options.signal.aborted) break;
              options.failed();
              await session.execute(sql`
                UPDATE outbox
                SET retry_after = clock_timestamp() + ${options.pollMs}::double precision * interval '1 millisecond'
                WHERE event_id = ${row.event_id}
              `);
              continue;
            }
            await options.afterPublish?.(session, event);
            await session.execute(sql`
              UPDATE outbox SET published_at = now(), retry_after = NULL
              WHERE event_id = ${row.event_id}
            `);
          }
          return rows.length;
        });
      } catch {
        options.failed();
      }
      if (count < options.batchSize && !options.signal.aborted) {
        await delay(options.pollMs, undefined, { signal: wake.signal }).catch(
          (error: unknown) => {
            if (!wake.signal.aborted) throw error;
          },
        );
      }
    }
  } finally {
    options.signal.removeEventListener('abort', interrupt);
    await unlisten?.();
  }
}
