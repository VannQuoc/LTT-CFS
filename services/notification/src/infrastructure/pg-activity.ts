import { recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { ActivityNotice } from './activity.js';
import { lockRecipient } from './pg-notifications.js';
import { queueEmail } from './pg-email.js';

export const activityConsumerName = 'notification-activity';

async function lockPost(tx: DbSession, id: string) {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${id}, 8))`,
  );
}

export class PgActivity {
  private readonly db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  async add(eventId: string, notice: ActivityNotice | null, window: number) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, activityConsumerName, eventId)) || !notice)
        return;
      const { recipientId, objectId, postId, type, outcome, occurredAt } =
        notice;
      await lockRecipient(tx, recipientId);
      const [erased] = await tx.execute(
        sql`SELECT 1 FROM erased_recipients WHERE user_id = ${recipientId}`,
      );
      if (erased) return;
      if (postId) {
        await lockPost(tx, postId);
        const [deleted] = await tx.execute(
          sql`SELECT 1 FROM deleted_notification_posts WHERE post_id = ${postId}`,
        );
        if (deleted) return;
      }
      if (type !== 'timetable_changed')
        await queueEmail(tx, recipientId, type, postId);
      if (window > 0) {
        const [grouped] = await tx.execute(sql`
          UPDATE activity_notifications SET count = count + 1,
            updated_at = greatest(updated_at, ${occurredAt}::timestamptz), read_at = NULL
          WHERE id = (
            SELECT id FROM activity_notifications
            WHERE recipient_id = ${recipientId} AND type = ${type} AND group_key = ${objectId}
              AND clock_timestamp() < window_started_at + make_interval(mins => ${window})
            ORDER BY window_started_at DESC LIMIT 1
          )
          RETURNING id
        `);
        if (grouped) return;
      }
      await tx.execute(sql`
        INSERT INTO activity_notifications
          (recipient_id, type, group_key, post_id, count, outcome, window_started_at, updated_at)
        VALUES (${recipientId}, ${type}, ${objectId}, ${postId}, 1, ${outcome}, clock_timestamp(), ${occurredAt})
      `);
    });
  }

  async deletePost(eventId: string, postId: string, occurredAt: string) {
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, activityConsumerName, eventId))) return;
      await lockPost(tx, postId);
      await tx.execute(sql`
        INSERT INTO deleted_notification_posts VALUES (${postId}, ${occurredAt})
        ON CONFLICT (post_id) DO UPDATE SET deleted_at = greatest(
          deleted_notification_posts.deleted_at, excluded.deleted_at
        )
      `);
      await tx.execute(
        sql`DELETE FROM activity_notifications WHERE post_id = ${postId}`,
      );
      await tx.execute(
        sql`DELETE FROM notification_email_queue WHERE post_id = ${postId}`,
      );
    });
  }

  async purge(days: number, batch: number) {
    await this.db.execute(sql`
      DELETE FROM activity_notifications WHERE id IN (
        SELECT id FROM activity_notifications
        WHERE updated_at < now() - make_interval(days => ${days}) ORDER BY updated_at LIMIT ${batch}
      )
    `);
    await this.db.execute(sql`
      DELETE FROM deleted_notification_posts WHERE post_id IN (
        SELECT post_id FROM deleted_notification_posts
        WHERE deleted_at < now() - make_interval(days => ${days}) ORDER BY deleted_at LIMIT ${batch}
      )
    `);
  }
}
