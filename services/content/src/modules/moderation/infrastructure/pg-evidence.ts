import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  contentActivitySubjects,
  contentItemExpired,
  moderationCaseClosedPayload,
  moderationScope,
} from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import type {
  moderationHoldInput,
  moderationTarget,
  moderationContentVisibility,
} from '@ltt/contracts';
import {
  matchPostId,
  publishPostMedia,
} from '../../posts/infrastructure/pg-posts.js';
import { matchCommentId } from '../../comments/infrastructure/pg-comments.js';
import {
  commentBlockCondition,
  postAudienceCondition,
} from '../../posts/infrastructure/audience.js';
import type {
  AudienceLookup,
  publicViewer,
} from '../../posts/infrastructure/audience.js';

type Target = z.output<typeof moderationTarget>;
type Scope = z.output<typeof moderationScope>;
type Row = {
  id: string;
  post_id: string;
  canonical_id: string;
  scope_type: 'school' | 'group' | null;
  scope_id: string | null;
  body: string;
  revision: number;
  anonymous: boolean;
  visible: boolean;
  allowed: boolean;
  reportable: boolean;
  reach: number;
};

function scope(row: Pick<Row, 'scope_type' | 'scope_id'>): Scope {
  return moderationScope.parse(
    row.scope_type
      ? { tier: row.scope_type, scopeId: row.scope_id }
      : { tier: 'platform' },
  );
}

import { activePost, activeContent, activeComment } from './visibility.js';
import { storyAccess } from '../../stories/store.js';

export const evidenceConsumer = 'content-moderation-closed';

async function target(
  db: Pick<ServiceDatabase, 'execute'>,
  input: Target,
  lock: boolean,
  viewer?: typeof publicViewer,
  actor?: string,
  graceHours?: number,
) {
  if (input.targetType === 'teacher_review' || input.targetType === 'message')
    return;
  const post = input.targetType === 'post';
  const match = post
    ? matchPostId(input.targetId)
    : matchCommentId(input.targetId);
  if (!match) return;
  const alias = post ? sql`p` : sql`c`;
  const commentVisible = post
    ? sql``
    : sql`AND c.status = 'visible' AND (${activeComment})`;
  const from = post
    ? sql`posts p`
    : sql`posts p JOIN comments c ON c.post_id = p.id`;
  const allowed = viewer
    ? sql`CASE WHEN p.audience_key LIKE 'story:%'
        THEN ${post && actor ? storyAccess(actor, viewer.blockedUserIds) : sql`false`}
        ELSE (${postAudienceCondition(viewer)}) ${post ? sql`` : sql`AND (${commentBlockCondition(viewer)})`} END`
    : sql`true`;
  // Giữ khoá bài trước bình luận để tuần tự hoá với xoá và cascade.
  if (lock) {
    const [parent] = await db.execute(
      sql`SELECT p.id FROM ${from} WHERE ${match} FOR UPDATE OF p`,
    );
    if (!parent) return;
  }
  const [row] = await db.execute<Row>(sql`
    SELECT ${alias}.id, p.id AS post_id, p.scope_type, p.scope_id,
      coalesce(${alias}.public_id, ${alias}.id) AS canonical_id,
      ${alias}.body, ${alias}.revision, ${alias}.anonymous,
      (${allowed}) AS allowed,
      (p.status = 'visible' AND (${activeContent}) ${commentVisible}) AS visible,
      coalesce(p.expires_at <= statement_timestamp()
        AND p.expires_at + make_interval(hours => ${graceHours ?? 0}) > statement_timestamp()
        AND p.erased_at IS NULL AND p.withdrawn_at IS NULL, false) AS reportable,
      (SELECT count(*)::integer FROM reactions
        WHERE target_type = ${input.targetType} AND target_id = ${alias}.id) AS reach
    FROM ${from} WHERE ${match} ${lock && !post ? sql`FOR UPDATE OF c` : sql``}
  `);
  return row;
}

import type { createMediaClient } from '../../posts/infrastructure/media.js';

export class PgEvidence {
  private readonly db: ServiceDatabase;
  private readonly audience: AudienceLookup | undefined;
  private readonly expiryGrace: (() => number) | undefined;

  private readonly media:
    Pick<ReturnType<typeof createMediaClient>, 'hold' | 'evidence'> | undefined;

  constructor(
    db: ServiceDatabase,
    media?: Pick<ReturnType<typeof createMediaClient>, 'hold' | 'evidence'>,
    audience?: AudienceLookup,
    expiryGrace?: () => number,
  ) {
    this.db = db;
    this.media = media;
    this.audience = audience;
    this.expiryGrace = expiryGrace;
  }

  async version(input: Target & { reporterId?: string }) {
    const viewer = input.reporterId
      ? await this.audience?.(input.reporterId)
      : undefined;
    const row = await target(
      this.db,
      input,
      false,
      viewer,
      input.reporterId,
      this.expiryGrace?.(),
    );
    if (row && !row.allowed) return 'not_found' as const;
    return row
      ? {
          version: row.revision,
          scope: scope(row),
          visible: row.visible,
          ...(row.reportable && { reportable: true as const }),
          canonicalId: row.canonical_id,
          ...(viewer && { audienceChecked: true as const }),
        }
      : null;
  }

  async hold(input: z.output<typeof moderationHoldInput>) {
    const viewer = await this.audience?.(input.reporterId);
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.caseId}, 4))`,
      );
      const [previous] = await tx.execute<Row>(sql`
        SELECT scope_type, scope_id, reach FROM content_holds WHERE case_id = ${input.caseId}
      `);
      const row = await target(tx, input, true, viewer, input.reporterId);
      if (row && !row.allowed) return 'not_found' as const;
      if (previous)
        return {
          available: true,
          scope: scope(previous),
          reach: previous.reach,
        };
      if (!row || (row.body === '' && row.revision === input.version))
        return { available: false };
      const [historical] =
        row.revision === input.version
          ? []
          : await tx.execute<{ body: string }>(sql`
        SELECT body FROM content_versions WHERE target_type = ${input.targetType}
          AND target_id = ${row.id} AND version = ${input.version}
      `);
      const body = row.revision === input.version ? row.body : historical?.body;
      if (!body) return 'unknown_version' as const;
      if (input.targetType === 'post') {
        const [attachment] = await tx.execute(
          sql`SELECT 1 FROM post_attachments WHERE post_id = ${row.id} LIMIT 1`,
        );
        if (
          attachment &&
          (!this.media ||
            !(await this.media.hold(input.caseId, row.canonical_id)))
        )
          throw new Error('Chưa giữ được ảnh bằng chứng.');
      }
      await tx.execute(sql`
        INSERT INTO content_holds (case_id, target_type, target_id, post_id, pinned_version,
          body, anonymous, scope_type, scope_id, reach)
        VALUES (${input.caseId}, ${input.targetType}, ${row.id}, ${row.post_id},
          ${input.version}, ${body}, ${row.anonymous}, ${row.scope_type}, ${row.scope_id}, ${row.reach})
      `);
      return { available: true, scope: scope(row), reach: row.reach };
    });
  }

  async read(caseId: string, contextLimit?: number) {
    const [evidence] = await this.db.execute(sql`
      SELECT h.body, h.anonymous, h.pinned_version AS version,
        CASE
          WHEN p.erased_at IS NOT NULL OR p.withdrawn_at IS NOT NULL OR c.withdrawn_at IS NOT NULL
            OR p.moderation_removed_at IS NOT NULL OR c.moderation_removed_at IS NOT NULL THEN 'removed'
          WHEN p.expires_at <= now() THEN 'expired'
          WHEN p.status = 'hidden' OR c.status = 'hidden' OR p.moderation_hidden_at IS NOT NULL
            OR c.moderation_hidden_at IS NOT NULL THEN 'hidden'
          ELSE 'visible'
        END AS state
      FROM content_holds h JOIN posts p ON p.id = h.post_id
      LEFT JOIN comments c ON h.target_type = 'comment' AND c.id = h.target_id
      WHERE h.case_id = ${caseId}
    `);
    if (!evidence) return { evidence: null };
    const [attachment] = await this.db.execute(sql`SELECT 1 FROM content_holds h
      JOIN post_attachments a ON a.post_id = h.post_id
      WHERE h.case_id = ${caseId} AND h.target_type = 'post' LIMIT 1`);
    const media =
      attachment && this.media ? await this.media.evidence(caseId) : undefined;
    const result = { evidence, ...(media?.length && { media }) };
    if (contextLimit === undefined) return result;
    const [post] = await this.db.execute<{ body: string }>(sql`
      SELECT p.body FROM content_holds h JOIN posts p ON p.id = h.post_id
      WHERE h.case_id = ${caseId} AND h.target_type = 'comment'
        AND p.status = 'visible' AND (${activePost})`);
    const comments = await this.db.execute<{ id: string; body: string }>(sql`
      SELECT coalesce(c.public_id, c.id) AS id, c.body FROM content_holds h
      JOIN posts p ON p.id = h.post_id
      JOIN comments c ON c.post_id = h.post_id
      LEFT JOIN comments reported ON h.target_type = 'comment' AND reported.id = h.target_id
      WHERE h.case_id = ${caseId} AND c.id <> h.target_id
        AND c.parent_id IS NOT DISTINCT FROM reported.parent_id
        AND p.status = 'visible' AND (${activePost}) AND c.status = 'visible' AND (${activeComment})
      ORDER BY abs(extract(epoch FROM c.created_at - coalesce(reported.created_at, h.created_at))), c.id
      LIMIT ${contextLimit}`);
    return { ...result, context: { post: post?.body ?? null, comments } };
  }

  async owns(caseId: string, userId: string) {
    const [result] = await this.db.execute<{ owns: boolean }>(sql`
      SELECT CASE WHEN h.anonymous THEN EXISTS (
        SELECT 1 FROM anonymous_authorship a WHERE a.content_type = h.target_type
          AND a.content_id = h.target_id AND a.user_id = ${userId}
      ) ELSE coalesce(c.author_id, CASE WHEN h.target_type = 'post' THEN coalesce(p.actor_user_id, CASE WHEN p.author_account_id IS NULL THEN p.author_id END) END)
          = ${userId}::uuid END AS owns
      FROM content_holds h JOIN posts p ON h.post_id = p.id
      LEFT JOIN comments c ON h.target_type = 'comment' AND c.id = h.target_id
      WHERE h.case_id = ${caseId} AND p.erased_at IS NULL
    `);
    return { owns: result?.owns === true };
  }

  async sanctionSubject(caseId: string) {
    const [row] = await this.db.execute<{ userId: string | null }>(sql`
      SELECT CASE WHEN h.target_type = 'post' THEN coalesce(p.actor_user_id, CASE WHEN p.author_account_id IS NULL THEN p.author_id END) ELSE c.author_id END AS "userId"
      FROM content_holds h JOIN posts p ON p.id = h.post_id
      LEFT JOIN comments c ON h.target_type = 'comment' AND c.id = h.target_id
      WHERE h.case_id = ${caseId} AND NOT h.anonymous AND p.erased_at IS NULL
        AND coalesce(c.author_id, p.actor_user_id, CASE WHEN p.author_account_id IS NULL THEN p.author_id END) <> '00000000-0000-0000-0000-000000000000'
    `);
    return { userId: row?.userId ?? null };
  }

  async visibility(input: z.output<typeof moderationContentVisibility>) {
    return this.db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.operationId}, 4))`,
      );
      const [previous] = await tx.execute<{ applied: boolean }>(sql`
        SELECT applied FROM content_moderation_operations WHERE case_id = ${input.caseId}
          AND id = ${input.operationId} AND mode = ${input.mode}
      `);
      if (previous) return previous;
      const [held] = await tx.execute<{
        target_type: string;
        target_id: string;
        post_id: string;
        canonical_id: string;
      }>(sql`
        SELECT target_type, target_id, post_id FROM content_holds WHERE case_id = ${input.caseId}
      `);
      let applied = false;
      if (held) {
        const [post] = await tx.execute<{
          moderation_removed_at: string | null;
        }>(sql`SELECT moderation_removed_at FROM posts WHERE id = ${held.post_id}
          AND withdrawn_at IS NULL AND erased_at IS NULL
          AND (expires_at IS NULL OR expires_at > now()) FOR UPDATE`);
        if (post) {
          const table =
            held.target_type === 'post' ? sql`posts` : sql`comments`;
          const rows = await tx.execute<{ public_id: string }>(sql`
            UPDATE ${table} SET
              moderation_case_id = CASE WHEN ${input.mode} = 'restore' THEN NULL ELSE ${input.caseId}::uuid END,
              moderation_hidden_at = CASE WHEN ${input.mode} = 'hide' THEN now() ELSE NULL END,
              moderation_removed_at = CASE WHEN ${input.mode} = 'remove' THEN now() ELSE NULL END
            WHERE id = ${held.target_id} AND withdrawn_at IS NULL
              AND (moderation_case_id = ${input.caseId}
                OR (moderation_case_id IS NULL AND ${input.mode} <> 'restore'))
              AND (${input.mode} <> 'hide' OR moderation_removed_at IS NULL)
            RETURNING coalesce(public_id, id) AS public_id
          `);
          applied = rows.length === 1;
          if (applied && held.target_type === 'post')
            await publishPostMedia(tx, held.post_id);
          const [removed] = rows;
          if (
            removed &&
            held.target_type === 'post' &&
            input.mode === 'remove' &&
            !post.moderation_removed_at
          )
            await enqueue(
              tx,
              activityEvent(
                randomUUID(),
                contentActivitySubjects.post_removed,
                { id: removed.public_id },
              ),
            );
        }
      }
      await tx.execute(
        sql`INSERT INTO content_moderation_operations (case_id, id, applied, mode)
          VALUES (${input.caseId}, ${input.operationId}, ${applied}, ${input.mode})`,
      );
      return { applied };
    });
  }

  async release(
    event: { event_id: string; payload: unknown },
    retentionDays: number,
  ) {
    const { caseId, outcome, closedAt } = moderationCaseClosedPayload.parse(
      event.payload,
    );
    await this.db.transaction(async (tx) => {
      if (!(await recordInbox(tx, evidenceConsumer, event.event_id))) return;
      if (outcome === 'violation') {
        await tx.execute(sql`UPDATE content_holds SET released_at = ${closedAt},
          purge_at = ${closedAt}::timestamptz + make_interval(days => ${retentionDays})
          WHERE case_id = ${caseId} AND released_at IS NULL`);
      } else {
        await tx.execute(
          sql`DELETE FROM content_holds WHERE case_id = ${caseId}`,
        );
      }
    });
  }

  async purge(limits: {
    batch: number;
    expiryHours: number;
    withdrawnDays: number;
    removedDays: number;
  }) {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM content_holds WHERE case_id IN (
        SELECT case_id FROM content_holds WHERE purge_at <= now()
        ORDER BY purge_at LIMIT ${limits.batch} FOR UPDATE SKIP LOCKED)`);
      await tx.execute(sql`DELETE FROM content_moderation_operations WHERE (case_id, id, mode) IN (
        SELECT case_id, id, mode FROM content_moderation_operations
        WHERE created_at < now() - make_interval(days => ${limits.removedDays})
        ORDER BY created_at LIMIT ${limits.batch} FOR UPDATE SKIP LOCKED)`);
      // Chỉ dọn bình luận theo lô trên bài đã khoá. Giữ chỗ trả lời khi còn nhánh con.
      const comments = await tx.execute<{ id: string }>(sql`
        SELECT c.id FROM comments c JOIN posts p ON p.id = c.post_id
        WHERE (c.withdrawn_at <= now() - make_interval(days => ${limits.withdrawnDays})
          OR c.moderation_removed_at <= now() - make_interval(days => ${limits.removedDays}))
          AND NOT EXISTS (SELECT 1 FROM content_holds h WHERE h.post_id = p.id)
        ORDER BY p.id, c.id LIMIT ${limits.batch} FOR UPDATE OF p, c SKIP LOCKED`);
      for (const { id } of comments) {
        const [deleted] =
          await tx.execute(sql`DELETE FROM comments c WHERE c.id = ${id}
          AND NOT EXISTS (SELECT 1 FROM comments child WHERE child.parent_id = c.id)
          RETURNING c.id`);
        if (!deleted) {
          await tx.execute(sql`UPDATE comments SET status = 'removed', body = '', author_display_name = NULL,
            hidden_at = NULL, hidden_by = NULL, moderation_removed_at = NULL, withdrawn_at = NULL
            WHERE id = ${id}`);
          await tx.execute(
            sql`DELETE FROM content_versions WHERE target_type = 'comment' AND target_id = ${id}`,
          );
          await tx.execute(
            sql`DELETE FROM anonymous_authorship WHERE content_type = 'comment' AND content_id = ${id}`,
          );
        }
      }
      const rows = await tx.execute<{ id: string }>(sql`SELECT p.id FROM posts p
        WHERE (p.erased_at IS NOT NULL
          OR p.expires_at <= now() - make_interval(hours => ${limits.expiryHours})
          OR p.withdrawn_at <= now() - make_interval(days => ${limits.withdrawnDays})
          OR p.moderation_removed_at <= now() - make_interval(days => ${limits.removedDays}))
          AND NOT EXISTS (SELECT 1 FROM content_holds h WHERE h.post_id = p.id)
        ORDER BY p.id LIMIT ${limits.batch} FOR UPDATE SKIP LOCKED`);
      for (const { id } of rows) {
        await tx.execute(sql`DELETE FROM anonymous_authorship
          WHERE (content_type = 'post' AND content_id = ${id})
            OR (content_type = 'comment' AND content_id IN (SELECT id FROM comments WHERE post_id = ${id}))`);
        const [deleted] = await tx.execute<{
          public_id: string;
          expired: boolean;
          already_deleted: boolean;
          revision: number;
        }>(sql`
          DELETE FROM posts p WHERE id = ${id}
            AND NOT EXISTS (SELECT 1 FROM content_holds h WHERE h.post_id = p.id)
          RETURNING coalesce(p.public_id, p.id) AS public_id,
            (p.expires_at <= now()) IS TRUE AS expired,
            (p.withdrawn_at IS NOT NULL OR p.erased_at IS NOT NULL) AS already_deleted, p.revision
        `);
        if (deleted && !deleted.already_deleted)
          await enqueue(
            tx,
            activityEvent(randomUUID(), contentActivitySubjects.post_deleted, {
              id: deleted.public_id,
            }),
          );
        if (deleted?.expired)
          await enqueue(tx, {
            subject: contentItemExpired,
            envelope: {
              event_id: randomUUID(),
              entity_id: deleted.public_id,
              version: deleted.revision,
              payload: { targetType: 'post', targetId: deleted.public_id },
            },
            trace: {},
          });
      }
    });
  }
}
