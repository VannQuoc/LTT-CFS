import { sql } from '@ltt/db-kit';

export const exportProjection = (user: string) => ({
  assets: sql`
    SELECT id, purpose, status, created_at, published_at, expires_at
    FROM media_assets
    WHERE owner_account_id = ${user} AND status <> 'deleted'
  `,
});
