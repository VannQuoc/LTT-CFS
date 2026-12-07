import type { contentNotificationQuery } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { z } from 'zod';
import {
  activeComment,
  activePost,
} from '../../moderation/infrastructure/visibility.js';

export async function findNotificationRecipient(
  db: DbSession,
  { id, kind }: z.output<typeof contentNotificationQuery>,
  allowed: (recipientId: string, actorId: string | null) => Promise<boolean>,
) {
  // Giải mã tác giả ẩn danh trong Content, chỉ trả thông tin định tuyến cho Notification.
  const source =
    kind === 'reaction'
      ? sql`SELECT r.user_id AS actor_id,
        CASE WHEN r.target_type = 'post' THEN r.target_id ELSE c.post_id END AS post_id,
        c.id AS comment_id
      FROM reactions r LEFT JOIN comments c ON r.target_type = 'comment' AND c.id = r.target_id
      WHERE r.notification_id = ${id}`
      : kind === 'post_removed'
        ? sql`SELECT NULL::uuid AS actor_id, id AS post_id, NULL::uuid AS comment_id
        FROM posts WHERE (public_id = ${id} OR (public_id IS NULL AND posts.id = ${id}))
          AND moderation_removed_at IS NOT NULL AND erased_at IS NULL AND withdrawn_at IS NULL`
        : sql`SELECT coalesce(a.user_id, c.author_id) AS actor_id, c.post_id,
          coalesce(c.reply_to_id, c.parent_id) AS comment_id
        FROM comments c
        LEFT JOIN anonymous_authorship a ON a.content_type = 'comment' AND a.content_id = c.id
        WHERE (c.public_id = ${id} OR (c.public_id IS NULL AND c.id = ${id}))
          AND c.status = 'visible' AND (${activeComment})
          AND (c.parent_id IS NOT NULL) = ${kind === 'reply'}`;
  const [target] = await db.execute<{
    actorId: string | null;
    recipientId: string | null;
    objectId: string;
    postId: string;
  }>(sql`
    SELECT source.actor_id AS "actorId",
      coalesce(a.user_id, CASE WHEN c.id IS NOT NULL THEN c.author_id WHEN p.author_account_id IS NULL THEN p.author_id END) AS "recipientId",
      coalesce(c.public_id, c.id, p.public_id, p.id) AS "objectId",
      coalesce(p.public_id, p.id) AS "postId"
    FROM (${source}) source
    JOIN posts p ON p.id = source.post_id
    LEFT JOIN comments c ON c.id = source.comment_id
    LEFT JOIN anonymous_authorship a
      ON a.content_type = CASE WHEN c.id IS NULL THEN 'post' ELSE 'comment' END
      AND a.content_id = coalesce(c.id, p.id)
    WHERE (${kind === 'post_removed'} OR (p.status = 'visible' AND (${activePost})))
      AND (source.comment_id IS NULL OR (c.status = 'visible' AND (${activeComment})))
  `);
  if (!target?.recipientId || (kind !== 'post_removed' && !target.actorId))
    return { notice: null };
  const { actorId, recipientId, objectId, postId } = target;
  if (recipientId === actorId || !(await allowed(recipientId, actorId)))
    return { notice: null };
  return { notice: { recipientId, objectId, postId } };
}
