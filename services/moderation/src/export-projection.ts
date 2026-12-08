import { sql } from '@ltt/db-kit';

export const exportProjection = (user: string) => ({
  reports: sql`
    SELECT id, reason, note, created_at
    FROM reports
    WHERE reporter_id = ${user}
  `,
  appeals: sql`
    SELECT id, body, result, created_at, decided_at
    FROM appeals
    WHERE user_id = ${user}
  `,
});
