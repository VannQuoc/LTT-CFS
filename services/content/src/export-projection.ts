import { sql } from '@ltt/db-kit';
import { unexpiredPost } from './modules/moderation/infrastructure/visibility.js';

export const exportProjection = (user: string) => ({
  savedPosts: sql`
    SELECT COALESCE(p.public_id, p.id) AS post_id, s.saved_at
    FROM saved_posts s JOIN posts p ON p.id = s.post_id
    WHERE s.user_id = ${user} AND ${unexpiredPost}
    ORDER BY s.saved_at DESC, s.post_id DESC
  `,
  posts: sql`
    WITH own_posts AS (
      SELECT id FROM posts
      WHERE (NOT anonymous AND author_account_id IS NULL AND author_id = ${user})
        OR actor_user_id = ${user}
      UNION ALL
      SELECT content_id FROM anonymous_authorship
      WHERE user_id = ${user} AND content_type = 'post'
    )
    SELECT COALESCE(p.public_id, p.id) AS id, p.body, p.anonymous, p.status, p.created_at
    FROM own_posts own JOIN posts p ON p.id = own.id
    WHERE p.erased_at IS NULL AND ${unexpiredPost}
  `,
  comments: sql`
    WITH own_comments AS (
      SELECT id FROM comments WHERE NOT anonymous AND author_id = ${user}
      UNION ALL
      SELECT content_id FROM anonymous_authorship
      WHERE user_id = ${user} AND content_type = 'comment'
    )
    SELECT COALESCE(c.public_id, c.id) AS id, COALESCE(p.public_id, p.id) AS post_id,
      c.body, c.anonymous, c.status, c.created_at
    FROM own_comments own JOIN comments c ON c.id = own.id
    JOIN posts p ON p.id = c.post_id
    WHERE ${unexpiredPost}
  `,
  reactions: sql`
    SELECT r.target_type, COALESCE(p.public_id, p.id, c.public_id, c.id) AS target_id,
      r.kind, r.created_at, r.updated_at
    FROM reactions r
    LEFT JOIN posts p ON r.target_type = 'post' AND r.target_id = p.id
    LEFT JOIN comments c ON r.target_type = 'comment' AND r.target_id = c.id
    LEFT JOIN posts parent ON c.post_id = parent.id
    WHERE r.user_id = ${user} AND ${unexpiredPost}
      AND (parent.expires_at IS NULL OR parent.expires_at > statement_timestamp())
  `,
});
