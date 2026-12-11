import type { contentNotificationQuery } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { z } from 'zod';
import {
  activeComment,
  activePost,
} from '../../moderation/infrastructure/visibility.js';
import { postAudienceCondition } from '../../posts/infrastructure/audience.js';
import type { AudienceLookup } from '../../posts/infrastructure/audience.js';

async function canRead(
  db: DbSession,
  postId: string,
  recipientId: string,
  audience?: AudienceLookup,
) {
  if (!audience) return true;
  const viewer = await audience(recipientId);
  const [row] = await db.execute(sql`
    SELECT 1 FROM posts p WHERE coalesce(p.public_id, p.id) = ${postId}
      AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})
  `);
  return !!row;
}

export async function findNotificationRecipient(
  db: DbSession,
  { id, kind }: z.output<typeof contentNotificationQuery>,
  allowed: (recipientId: string, actorId: string | null) => Promise<boolean>,
  audience?: AudienceLookup,
) {
  if (kind === 'mention')
    return findMentionRecipient(db, id, allowed, audience);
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
  if (
    kind !== 'post_removed' &&
    !(await canRead(db, postId, recipientId, audience))
  )
    return { notice: null };
  return { notice: { recipientId, objectId, postId } };
}

async function findMentionRecipient(
  db: DbSession,
  id: string,
  allowed: (recipientId: string, actorId: string | null) => Promise<boolean>,
  audience?: AudienceLookup,
) {
  const [row] = await db.execute<{
    recipientId: string;
    actorId: string | null;
    postActorId: string | null;
    objectId: string;
    postId: string;
  }>(sql`
    SELECT m.user_id AS "recipientId",
      CASE WHEN c.id IS NOT NULL THEN coalesce(ca.user_id, c.author_id)
        ELSE post_author.user_id END AS "actorId",
      post_author.user_id AS "postActorId",
      coalesce(c.public_id, c.id, p.id) AS "objectId",
      coalesce(p.public_id, p.id) AS "postId"
    FROM content_mentions m
    LEFT JOIN comments c ON c.id = m.comment_id
    JOIN posts p ON p.id = coalesce(m.post_id, c.post_id)
    LEFT JOIN comments parent ON parent.id = c.parent_id
    LEFT JOIN anonymous_authorship ca ON ca.content_type = 'comment' AND ca.content_id = c.id
    LEFT JOIN anonymous_authorship pa ON pa.content_type = 'post' AND pa.content_id = p.id
    CROSS JOIN LATERAL (SELECT CASE
      WHEN p.anonymous THEN pa.user_id
      WHEN p.author_account_id IS NOT NULL THEN p.actor_user_id
      ELSE p.author_id END AS user_id) post_author
    WHERE m.id = ${id} AND p.status = 'visible' AND (${activePost})
      AND (c.id IS NULL OR (c.status = 'visible' AND (${activeComment})))
      AND (parent.id IS NULL OR (parent.moderation_hidden_at IS NULL AND parent.moderation_removed_at IS NULL))
  `);
  if (
    !row?.actorId ||
    row.actorId === row.recipientId ||
    !(await allowed(row.recipientId, row.actorId))
  )
    return { notice: null };
  const { recipientId, objectId, postId, postActorId } = row;
  if (!(await canRead(db, postId, recipientId, audience)))
    return { notice: null };
  if (
    postActorId &&
    postActorId !== recipientId &&
    postActorId !== row.actorId &&
    !(await allowed(recipientId, postActorId))
  )
    return { notice: null };
  return { notice: { recipientId, objectId, postId } };
}
