import { sql } from '@ltt/db-kit';

export const activePost = sql`p.withdrawn_at IS NULL AND p.erased_at IS NULL
  AND p.moderation_hidden_at IS NULL AND p.moderation_removed_at IS NULL
  AND (p.expires_at IS NULL OR p.expires_at > statement_timestamp())`;
export const publicSlicePost = sql`(${activePost}) AND p.scope_type IS NULL`;
export const activeComment = sql`c.moderation_hidden_at IS NULL AND c.moderation_removed_at IS NULL`;
