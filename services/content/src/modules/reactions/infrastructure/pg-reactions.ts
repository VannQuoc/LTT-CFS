import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  contentActivitySubjects,
  confessionId,
} from '@ltt/contracts';
import {
  activePost,
  activeComment,
} from '../../moderation/infrastructure/visibility.js';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { matchCommentId } from '../../comments/infrastructure/pg-comments.js';
import { matchPostId } from '../../posts/infrastructure/pg-posts.js';
import type { ReactionStore } from '../application/reactions.js';
import type { ReactionSummary, ReactionTarget } from '../domain/reaction.js';

type Counts = Pick<ReactionSummary, 'counts' | 'mine'>;
type ResolvedCounts = Counts & { request_id: string };

function summary(
  target: ReactionTarget,
  id: string,
  { counts, mine }: Counts,
): ReactionSummary {
  return {
    target,
    id,
    counts,
    total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    mine,
  };
}

function aggregate(
  target: ReactionTarget,
  actor: string,
  kinds: readonly string[],
) {
  return sql`
    SELECT COALESCE(jsonb_object_agg(kind, tally), '{}'::jsonb) AS counts,
      max(kind) FILTER (WHERE mine) AS mine
    FROM (
      SELECT kind, count(*) AS tally, bool_or(user_id = ${actor}) AS mine
      FROM reactions
      WHERE target_type = ${target} AND target_id = resolved.id
        AND kind = ANY(${sql.param(kinds)}::text[])
      GROUP BY kind
    ) grouped`;
}

import {
  commentBlockCondition,
  postAudienceCondition,
  publicViewer,
} from '../../posts/infrastructure/audience.js';
import type { AudienceLookup } from '../../posts/infrastructure/audience.js';

async function lockTarget(
  tx: DbSession,
  target: ReactionTarget,
  id: string,
  viewer: typeof publicViewer,
) {
  // Khóa chia sẻ chặn ẩn hoặc xóa đối tượng trong lúc ghi, đồng thời cho phép nhiều người thả cảm xúc.
  if (target === 'post') {
    const match = matchPostId(id);
    if (!match) return undefined;
    const [row] = await tx.execute<{ id: string }>(sql`
      SELECT p.id FROM posts p WHERE ${match} AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)}) FOR SHARE`);
    return row?.id;
  }

  const match = matchCommentId(id);
  if (!match) return undefined;
  // Khóa bài trước bình luận theo thứ tự xóa dây chuyền.
  const [post] = await tx.execute<{ id: string }>(sql`
    SELECT p.id FROM posts p
    WHERE p.id = (SELECT c.post_id FROM comments c WHERE ${match})
      AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})
    FOR SHARE`);
  if (!post) return undefined;
  const [row] = await tx.execute<{ id: string }>(sql`
    SELECT c.id FROM comments c
    WHERE c.post_id = ${post.id} AND (${commentBlockCondition(viewer)}) AND ${match} AND c.status = 'visible' AND (${activeComment})
    FOR SHARE`);
  return row?.id;
}

export class PgReactions implements ReactionStore {
  private readonly database: ServiceDatabase;
  private readonly audience: AudienceLookup | undefined;

  constructor(database: ServiceDatabase, audience?: AudienceLookup) {
    this.database = database;
    this.audience = audience;
  }

  async change(
    actor: string,
    target: ReactionTarget,
    id: string,
    kind: string | null,
    allowedKinds: readonly string[],
  ) {
    const viewer = (await this.audience?.(actor)) ?? publicViewer;
    return this.database.transaction(async (tx) => {
      const internalId = await lockTarget(tx, target, id, viewer);
      if (!internalId) return undefined;
      if (kind === null) {
        await tx.execute(sql`
          DELETE FROM reactions WHERE target_type = ${target}
            AND target_id = ${internalId} AND user_id = ${actor}`);
      } else {
        const notificationId = randomUUID();
        const [changed] = await tx.execute<{ is_new: boolean }>(sql`
          INSERT INTO reactions (target_type, target_id, user_id, kind, notification_id)
          VALUES (${target}, ${internalId}, ${actor}, ${kind}, ${notificationId})
          ON CONFLICT (target_type, target_id, user_id)
          DO UPDATE SET kind = EXCLUDED.kind, updated_at = clock_timestamp()
          WHERE reactions.kind <> EXCLUDED.kind
          RETURNING notification_id = ${notificationId} AS is_new`);
        if (changed?.is_new)
          await enqueue(
            tx,
            activityEvent(randomUUID(), contentActivitySubjects.reaction, {
              id: notificationId,
            }),
          );
      }
      const [counts] = await tx.execute<Counts>(sql`
        SELECT tally.* FROM (SELECT ${internalId}::uuid AS id) resolved
        CROSS JOIN LATERAL (${aggregate(target, actor, allowedKinds)}) tally`);
      if (!counts) throw new Error('Thiếu kết quả đếm cảm xúc.');
      return summary(target, id, counts);
    });
  }

  async list(
    actor: string,
    ids: Parameters<ReactionStore['list']>[1],
    allowedKinds: readonly string[],
  ) {
    const viewer = (await this.audience?.(actor)) ?? publicViewer;
    const [posts, comments] = await Promise.all([
      this.listTargets(actor, 'post', ids.posts, allowedKinds, viewer),
      this.listTargets(actor, 'comment', ids.comments, allowedKinds, viewer),
    ]);
    return [...posts, ...comments];
  }

  private async listTargets(
    actor: string,
    target: ReactionTarget,
    ids: readonly string[] = [],
    allowedKinds: readonly string[],
    viewer: typeof publicViewer,
  ) {
    if (!ids.length) return [];
    const publicIds = sql.param(
      ids.filter((id) => confessionId.safeParse(id).success),
    );
    const internalIds = sql.param(
      ids.filter((id) => !confessionId.safeParse(id).success),
    );
    const targets =
      target === 'post'
        ? sql`
          SELECT p.id, coalesce(p.public_id, p.id) AS request_id FROM posts p
          WHERE p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)}) AND (
            (NOT p.anonymous AND p.id = ANY(${internalIds}::uuid[])) OR
            (p.anonymous AND p.public_id = ANY(${publicIds}::uuid[]))
          )`
        : sql`
          SELECT c.id, COALESCE(c.public_id, c.id) AS request_id
          FROM comments c JOIN posts p ON p.id = c.post_id
          WHERE c.status = 'visible' AND (${activeComment}) AND (${commentBlockCondition(viewer)}) AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)}) AND (
            (NOT c.anonymous AND c.id = ANY(${internalIds}::uuid[])) OR
            (c.anonymous AND c.public_id = ANY(${publicIds}::uuid[]))
          )`;
    const rows = await this.database.execute<ResolvedCounts>(sql`
      SELECT resolved.request_id, tally.*
      FROM (${targets}) resolved
      CROSS JOIN LATERAL (${aggregate(target, actor, allowedKinds)}) tally`);
    const byId = new Map<string, Counts>();
    for (const row of rows) {
      byId.set(row.request_id, row);
    }
    return ids.flatMap((id) => {
      const counts = byId.get(id.toLowerCase());
      return counts ? [summary(target, id, counts)] : [];
    });
  }
}
