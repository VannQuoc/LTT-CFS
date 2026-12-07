import { sql } from '@ltt/db-kit';

export const exportProjection = (user: string) => ({
  moderation: sql`
    SELECT id, type, count, outcome, updated_at, read_at
    FROM notifications
    WHERE recipient_id = ${user}
  `,
  activity: sql`
    SELECT id, type, count, outcome, updated_at, read_at
    FROM activity_notifications
    WHERE recipient_id = ${user}
  `,
});
