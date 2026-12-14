import { randomUUID } from 'node:crypto';
import { notificationEmailDelivery } from '@ltt/contracts';
import type { NotificationEmailType } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';

export async function queueEmail(
  tx: DbSession,
  recipient: string,
  type: NotificationEmailType,
  postId: string | null = null,
) {
  await tx.execute(sql`
    INSERT INTO notification_email_queue (id, recipient, type, post_id)
    VALUES (${randomUUID()}, ${recipient}, ${type}, ${postId})
  `);
}

export class PgEmailQueue {
  private readonly db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  pending(batch: number) {
    return this.db.execute<{ id: string }>(sql`
      SELECT id FROM notification_email_queue WHERE available_at <= now()
      ORDER BY available_at, id LIMIT ${batch}
    `);
  }

  async process(
    id: string,
    maxAgeHours: number,
    dispatch: (
      job: z.infer<typeof notificationEmailDelivery>,
    ) => Promise<Date | undefined>,
  ) {
    await this.db.transaction(async (tx) => {
      const [row] = await tx.execute<{
        id: string;
        recipient: string;
        type: string;
        expired: boolean;
      }>(sql`
        SELECT id, recipient, type, created_at <= now() - make_interval(hours => ${maxAgeHours}) AS expired
        FROM notification_email_queue WHERE id = ${id} AND available_at <= now()
        FOR UPDATE SKIP LOCKED
      `);
      if (!row) return;
      const { expired, ...job } = row;
      const retryAt = expired
        ? undefined
        : await dispatch(notificationEmailDelivery.parse(job));
      if (retryAt) {
        await tx.execute(sql`
          UPDATE notification_email_queue SET available_at = ${retryAt.toISOString()}::timestamptz
          WHERE id = ${id}
        `);
      } else {
        await tx.execute(
          sql`DELETE FROM notification_email_queue WHERE id = ${id}`,
        );
      }
    });
  }
}
