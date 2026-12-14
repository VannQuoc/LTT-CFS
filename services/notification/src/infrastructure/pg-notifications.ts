import { randomUUID } from 'node:crypto';
import {
  erasureCompletionSubjects,
  notificationItem,
  userErasureEnvelope,
} from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { Notice, NotificationType } from '../domain/notification-types.js';
import { queueEmail } from './pg-email.js';

export const consumerName = 'notification-events';

export async function lockRecipient(tx: DbSession, id: string) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))`,
  );
}

export class PgNotifications {
  private readonly db: ServiceDatabase;
  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  async add(
    type: NotificationType['type'],
    eventId: string,
    notices: readonly Notice[],
    window: number,
    pushPending: boolean,
  ) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      for (const notice of [...notices].sort((a, b) =>
        a.recipientId.localeCompare(b.recipientId),
      )) {
        const { recipientId, objectId, outcome, occurredAt } = notice;
        await lockRecipient(tx, recipientId);
        const [erased] = await tx.execute(
          sql`SELECT 1 FROM erased_recipients WHERE user_id = ${recipientId}`,
        );
        if (erased) continue;
        const [previous] = await tx.execute<{
          id: string;
          current: boolean;
          in_window: boolean;
        }>(sql`
          SELECT id, updated_at < ${occurredAt}::timestamptz AS current,
            window_started_at + make_interval(mins => ${window}) > ${occurredAt}::timestamptz AS in_window
          FROM notifications WHERE recipient_id = ${recipientId} AND type = ${type} AND group_key = ${objectId}
          ORDER BY updated_at DESC LIMIT 1
        `);
        if (previous && !previous.current) continue;
        if (type !== 'message') await queueEmail(tx, recipientId, type);
        if (previous?.in_window) {
          await tx.execute(sql`
            UPDATE notifications SET count = count + 1, updated_at = ${occurredAt}, outcome = ${outcome}, read_at = NULL, push_pending = ${pushPending}
            WHERE id = ${previous.id}
          `);
        } else {
          await tx.execute(sql`
            INSERT INTO notifications (recipient_id, type, group_key, count, outcome, window_started_at, updated_at, push_pending)
            VALUES (${recipientId}, ${type}, ${objectId}, 1, ${outcome}, ${occurredAt}, ${occurredAt}, ${pushPending})
          `);
        }
      }
    });
  }

  async list(
    userId: string,
    cursor: string | undefined,
    limit: number,
    activity = false,
  ) {
    const rows = await this.db.execute<{
      id: string;
      type: string;
      objectId: string;
      outcome: string;
      count: number;
      updatedAt: string;
      readAt: string | null;
    }>(sql`
      SELECT id, type, group_key AS "objectId", outcome, count, updated_at AS "updatedAt", read_at AS "readAt"
      FROM (
        SELECT id, type, group_key, outcome, count, updated_at, read_at
        FROM notifications WHERE recipient_id = ${userId}
          AND (${cursor ?? null}::uuid IS NULL OR id < ${cursor ?? null}::uuid)
        UNION ALL
        SELECT id, type, group_key, outcome, count, updated_at, read_at
        FROM activity_notifications WHERE ${activity} AND recipient_id = ${userId}
          AND (${cursor ?? null}::uuid IS NULL OR id < ${cursor ?? null}::uuid)
      ) visible
      ORDER BY id DESC LIMIT ${limit + 1}
    `);
    return {
      items: rows.slice(0, limit).map((row) =>
        notificationItem.parse({
          ...row,
          updatedAt: new Date(row.updatedAt).toISOString(),
          readAt: row.readAt ? new Date(row.readAt).toISOString() : null,
        }),
      ),
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }

  async unread(userId: string, activity = false) {
    const [row] = await this.db.execute<{ count: number }>(sql`
      SELECT (
        (SELECT count(*) FROM notifications WHERE recipient_id = ${userId} AND read_at IS NULL) +
        (SELECT count(*) FROM activity_notifications WHERE ${activity} AND recipient_id = ${userId} AND read_at IS NULL)
      )::int AS count
    `);
    return { count: row?.count ?? 0 };
  }

  async read(userId: string, id?: string, activity = false) {
    const [row] = await this.db.execute<{ count: number }>(sql`
      WITH changed AS (
        UPDATE notifications SET read_at = now(), push_pending = false
        WHERE recipient_id = ${userId} AND read_at IS NULL AND (${id ?? null}::uuid IS NULL OR id = ${id ?? null}::uuid)
        RETURNING 1
      ), activity_changed AS (
        UPDATE activity_notifications SET read_at = now()
        WHERE ${activity} AND recipient_id = ${userId} AND read_at IS NULL
          AND (${id ?? null}::uuid IS NULL OR id = ${id ?? null}::uuid)
        RETURNING 1
      ) SELECT ((SELECT count(*) FROM changed) + (SELECT count(*) FROM activity_changed))::int AS count
    `);
    return { count: row?.count ?? 0 };
  }

  async erase(event: unknown) {
    const {
      event_id: eventId,
      payload: { userId },
    } = userErasureEnvelope.parse(event);
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, consumerName, eventId))) return;
      await lockRecipient(tx, userId);
      await tx.execute(
        sql`INSERT INTO erased_recipients VALUES (${userId}) ON CONFLICT DO NOTHING`,
      );
      await tx.execute(
        sql`DELETE FROM notifications WHERE recipient_id = ${userId}`,
      );
      await tx.execute(
        sql`DELETE FROM push_subscriptions WHERE user_id = ${userId}`,
      );
      await tx.execute(
        sql`DELETE FROM push_dispatch WHERE user_id = ${userId}`,
      );
      await tx.execute(
        sql`DELETE FROM notification_email_queue WHERE recipient = ${userId}`,
      );
      await enqueue(tx, {
        subject: erasureCompletionSubjects.notification,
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
