import { sql } from '@ltt/db-kit';

export const exportProjection = (user: string) => ({
  preferences: sql`
    SELECT values, updated_at
    FROM user_prefs
    WHERE user_id = ${user}
  `,
});
