import { randomUUID } from 'node:crypto';
import {
  erasureCompletionSubjects,
  settingsChanged,
  userErasureEnvelope,
} from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { captureTrace } from '@ltt/service-kit';
import { SettingsFailure, SettingsVersionConflict } from '../domain/state.js';
import type { Value } from '../domain/state.js';

export const erasureConsumer = 'settings-user-erasure';
type Prefs = { version: number; values: Record<string, Value> };

const lockUser = (tx: DbSession, userId: string) =>
  tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${'prefs:' + userId}, 0))`,
  );

export class PgPreferences {
  private readonly database: ServiceDatabase;
  constructor(database: ServiceDatabase) {
    this.database = database;
  }

  async read(
    userId: string,
    session: DbSession = this.database,
  ): Promise<Prefs> {
    const [row] = await session.execute<Prefs>(sql`
      SELECT version, values FROM user_prefs WHERE user_id = ${userId}
    `);
    return row ?? { version: 0, values: {} };
  }

  change(
    userId: string,
    expected: number,
    values: Prefs['values'],
    requestId: string,
  ) {
    return this.update(userId, requestId, (current) => {
      if (current.version !== expected)
        throw new SettingsVersionConflict(current);
      return values;
    });
  }

  unsubscribe(userId: string, preference: string, requestId: string) {
    return this.update(userId, requestId, ({ values }) =>
      values[preference] !== false
        ? { ...values, [preference]: false }
        : undefined,
    );
  }

  private update(
    userId: string,
    requestId: string,
    merge: (current: Prefs) => Prefs['values'] | undefined,
  ) {
    return this.database.transaction(async (tx) => {
      await lockUser(tx, userId);
      if (
        (
          await tx.execute(
            sql`SELECT 1 FROM erased_users WHERE user_id = ${userId}`,
          )
        ).length
      )
        throw new SettingsFailure(403, 'forbidden');
      const current = await this.read(userId, tx);
      const values = merge(current);
      if (!values) return current;
      const version = current.version + 1;
      await tx.execute(sql`
        INSERT INTO user_prefs (user_id, values, version)
        VALUES (${userId}, ${JSON.stringify(values)}::jsonb, ${version})
        ON CONFLICT (user_id) DO UPDATE SET values = excluded.values,
          version = excluded.version, updated_at = now()
      `);
      await enqueue(tx, {
        subject: settingsChanged,
        envelope: {
          event_id: randomUUID(),
          entity_id: userId,
          version,
          payload: { bucket: 'uprefs', userId },
        },
        trace: captureTrace(requestId),
      });
      return { version, values };
    });
  }

  sync(
    userId: string,
    write: (row: Prefs & { userId: string }) => Promise<void>,
    session?: DbSession,
  ) {
    const run = async (tx: DbSession) => {
      await lockUser(tx, userId);
      const current = await this.read(userId, tx);
      if (!current.version) return false;
      await write({ userId, ...current });
      await tx.execute(sql`
        UPDATE user_prefs SET kv_synced_version = ${current.version}
        WHERE user_id = ${userId} AND kv_synced_version < ${current.version}
      `);
      return true;
    };
    return session ? run(session) : this.database.transaction(run);
  }

  async *users(limit: number) {
    let cursor = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const rows = await this.database.execute<{ userId: string }>(sql`
        SELECT user_id AS "userId" FROM user_prefs WHERE user_id > ${cursor}
        ORDER BY user_id LIMIT ${limit}
      `);
      for (const { userId } of rows) {
        cursor = userId;
        yield userId;
      }
      if (rows.length < limit) return;
    }
  }

  erase(event: EventEnvelope, remove: (userId: string) => Promise<void>) {
    const {
      event_id,
      payload: { userId },
    } = userErasureEnvelope.parse(event);
    return this.database.transaction(async (tx) => {
      await lockUser(tx, userId);
      if (!(await recordInbox(tx, erasureConsumer, event_id))) return;
      await tx.execute(
        sql`INSERT INTO erased_users (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`,
      );
      await tx.execute(sql`DELETE FROM user_prefs WHERE user_id = ${userId}`);
      await remove(userId);
      await enqueue(tx, {
        subject: erasureCompletionSubjects.settings,
        envelope: {
          event_id: randomUUID(),
          entity_id: userId,
          version: 1,
          payload: { userId },
        },
        trace: {},
      });
    });
  }
}
