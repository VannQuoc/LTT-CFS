import { sql } from '@ltt/db-kit';
import { settingsRegistry } from '@ltt/contracts';
import type { ServiceDatabase } from '@ltt/db-kit';
import { lockRecipient } from './pg-notifications.js';

export class PgPush {
  readonly #db: ServiceDatabase;
  constructor(database: ServiceDatabase) {
    this.#db = database;
  }

  async subscribe(userId: string, endpoint: string, limit: number) {
    return this.#db.transaction(async (tx) => {
      await lockRecipient(tx, userId);
      const rows = await tx.execute(sql`
        INSERT INTO push_subscriptions (user_id, endpoint)
        SELECT ${userId}, ${endpoint}
        WHERE NOT EXISTS (SELECT 1 FROM erased_recipients WHERE user_id = ${userId})
          AND (SELECT count(*) FROM push_subscriptions WHERE user_id = ${userId}) < ${limit}
        ON CONFLICT DO NOTHING RETURNING 1
      `);
      return { count: rows.length };
    });
  }

  async unsubscribe(userId: string, endpoint: string) {
    const rows = await this.#db.execute(sql`
      DELETE FROM push_subscriptions WHERE user_id = ${userId} AND endpoint = ${endpoint} RETURNING 1
    `);
    return { count: rows.length };
  }

  async pending(limit: number) {
    return this.#db.execute<{
      recipient: string;
      id: string;
      type: string;
    }>(sql`
      SELECT recipient_id AS recipient, id, type FROM notifications
      WHERE push_pending ORDER BY updated_at, id LIMIT ${limit}
    `);
  }

  async dispatch(
    userId: string,
    id: string,
    policy: {
      enabled: boolean;
      maxPerHour: number;
      ttlSeconds: number;
      windowSeconds?: number;
    },
    deliver: (endpoint: string) => Promise<number>,
    failed: () => void,
  ) {
    await this.#db.transaction(async (tx) => {
      await lockRecipient(tx, userId);
      const [candidate] = await tx.execute<{ fresh: boolean }>(sql`
        UPDATE notifications SET push_pending = false
        WHERE recipient_id = ${userId} AND id = ${id} AND push_pending AND read_at IS NULL
        RETURNING updated_at > now() - make_interval(secs => ${policy.ttlSeconds}) AS fresh
      `);
      if (!candidate?.fresh || !policy.enabled) return;
      const windowSeconds =
        policy.windowSeconds ??
        settingsRegistry['notification.push.rateWindowSeconds'].default;
      const [usage] = await tx.execute<{ count: number }>(sql`
        SELECT count(*)::int AS count FROM push_dispatch WHERE user_id = ${userId}
          AND sent_at > now() - make_interval(secs => ${windowSeconds})
      `);
      if (!usage || usage.count >= policy.maxPerHour) return;
      const devices = await tx.execute<{ endpoint: string }>(sql`
        SELECT endpoint FROM push_subscriptions WHERE user_id = ${userId}
      `);
      if (devices.length === 0) return;
      await tx.execute(
        sql`INSERT INTO push_dispatch VALUES (${userId}, now())`,
      );
      const results = await Promise.allSettled(
        devices.map(({ endpoint }) => deliver(endpoint)),
      );
      for (const [index, result] of results.entries()) {
        const endpoint = devices[index]?.endpoint;
        if (
          endpoint &&
          result.status === 'fulfilled' &&
          (result.value === 404 || result.value === 410)
        ) {
          await tx.execute(
            sql`DELETE FROM push_subscriptions WHERE user_id = ${userId} AND endpoint = ${endpoint}`,
          );
        } else if (
          result.status === 'rejected' ||
          result.value < 200 ||
          result.value >= 300
        ) {
          failed();
        }
      }
    });
  }

  async purge(
    days: number,
    batch: number,
    windowSeconds = settingsRegistry['notification.push.rateWindowSeconds']
      .default,
  ) {
    await this.#db.execute(sql`
      DELETE FROM notifications
      WHERE id IN (SELECT id FROM notifications
        WHERE updated_at < now() - make_interval(days => ${days}) ORDER BY updated_at LIMIT ${batch})
    `);
    await this.#db.execute(
      sql`DELETE FROM push_dispatch WHERE ctid IN (
        SELECT ctid FROM push_dispatch
        WHERE sent_at <= now() - make_interval(secs => ${windowSeconds})
        ORDER BY sent_at LIMIT ${batch}
      )`,
    );
  }
}
