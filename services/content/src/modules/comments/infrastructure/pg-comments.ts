import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  confessionId,
  contentActivitySubjects,
  postId,
} from '@ltt/contracts';
import {
  activePost,
  activeComment,
} from '../../moderation/infrastructure/visibility.js';
import { enqueue, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  matchPostId,
  publicPostIdSql,
} from '../../posts/infrastructure/pg-posts.js';
import type { Mentions } from '../../mentions/infrastructure/mentions.js';
import type { CommentStore } from '../application/comments.js';
import type {
  Comment,
  CommentDraft,
  CommentPosition,
  CommentThread,
} from '../domain/comment.js';

import { nilAuthorId } from '../domain/comment.js';

type CommentRow = Omit<Comment, 'author' | 'anonymousLabel'> & {
  authorId: string | null;
  displayName: string | null;
  label: 'post_author' | 'alias' | null;
  aliasNumber: number | null;
  positionId: string;
  positionCreatedAt: string;
};

export function matchCommentId(id: string) {
  if (confessionId.safeParse(id).success)
    return sql`c.public_id = ${id} AND c.anonymous`;
  if (postId.safeParse(id).success)
    return sql`c.id = ${id} AND NOT c.anonymous`;
  return undefined;
}

function ownsComment(actor: string) {
  if (actor === nilAuthorId) return sql`false`;
  return sql`CASE WHEN c.anonymous THEN EXISTS (
    SELECT 1 FROM anonymous_authorship a
    WHERE a.content_type = 'comment' AND a.content_id = c.id AND a.user_id = ${actor}
  ) ELSE c.author_id = ${actor} END`;
}

function projection(actor: string, rounding: number, creating = false) {
  const replyCount = creating
    ? sql`0`
    : sql`(
    SELECT count(*)::integer FROM comments r
    WHERE c.parent_id IS NULL AND r.parent_id = c.id AND r.status = 'visible'
  )`;
  return sql`
    COALESCE(c.public_id, c.id) AS id, ${publicPostIdSql()} AS "postId",
    COALESCE(parent.public_id, parent.id) AS "parentId",
    COALESCE(answer.public_id, answer.id) AS "replyToId",
    c.body, c.anonymous, c.status = 'removed' AS removed,
    to_char((CASE WHEN c.anonymous THEN date_bin(
      make_interval(mins => ${rounding}::integer), c.created_at,
      TIMESTAMPTZ '2000-01-01 00:00:00+00'
    ) ELSE c.created_at END) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
    CASE WHEN NOT c.anonymous AND c.status <> 'removed' THEN c.author_id END AS "authorId",
    CASE WHEN NOT c.anonymous AND c.status <> 'removed' THEN c.author_display_name END AS "displayName",
    CASE WHEN c.status <> 'removed' THEN c.anonymous_label END AS label,
    CASE WHEN c.status <> 'removed' THEN c.alias_number END AS "aliasNumber",
    CASE WHEN c.status <> 'removed' THEN (${ownsComment(actor)}) ELSE false END AS mine,
    ${replyCount} AS "replyCount", c.id AS "positionId",
    to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "positionCreatedAt"
  `;
}

const references = sql`
  LEFT JOIN comments parent ON parent.id = c.parent_id
  LEFT JOIN comments answer ON answer.id = c.reply_to_id
`;

function mapComment(row: CommentRow): Comment {
  const {
    id,
    postId,
    parentId,
    replyToId,
    body,
    createdAt,
    anonymous,
    mine,
    removed,
    replyCount,
    authorId,
    displayName,
    label,
    aliasNumber,
  } = row;
  return {
    id,
    postId,
    parentId,
    replyToId,
    body,
    createdAt,
    anonymous,
    mine,
    removed,
    replyCount,
    ...(!removed && row.mentions?.length && { mentions: row.mentions }),
    author: authorId && displayName ? { id: authorId, displayName } : null,
    anonymousLabel:
      label === 'post_author'
        ? { kind: label }
        : label === 'alias' && aliasNumber !== null
          ? { kind: label, number: aliasNumber }
          : null,
  };
}

import {
  commentBlockCondition,
  postAudienceCondition,
  publicViewer,
} from '../../posts/infrastructure/audience.js';
import type { AudienceLookup } from '../../posts/infrastructure/audience.js';

export class PgComments implements CommentStore {
  readonly #db: ServiceDatabase;
  readonly #roundingMinutes: () => number;
  readonly #audience: AudienceLookup | undefined;
  readonly #mentions: Mentions | undefined;

  constructor(
    db: ServiceDatabase,
    roundingMinutes: () => number,
    mentions?: Mentions,
    audience?: AudienceLookup,
  ) {
    this.#db = db;
    this.#mentions = mentions;
    this.#audience = audience;
    this.#roundingMinutes = roundingMinutes;
  }

  async list(
    actor: string,
    thread: CommentThread,
    id: string,
    cursor: CommentPosition | undefined,
    limit: number,
  ) {
    const topLevel = thread === 'comments';
    const match = topLevel ? matchPostId(id) : matchCommentId(id);
    if (!match) return undefined;
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    const scope = topLevel
      ? sql`SELECT p.id, p.id AS post_id FROM posts p WHERE ${match} AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})`
      : sql`SELECT c.id, p.id AS post_id FROM comments c JOIN posts p ON p.id = c.post_id
        WHERE ${match} AND (${commentBlockCondition(viewer)}) AND c.parent_id IS NULL AND c.status IN ('visible', 'removed')
          AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})`;
    const inThread = topLevel
      ? sql`c.post_id = scope.id AND c.parent_id IS NULL AND (
          c.status = 'visible' AND (${activeComment}) OR (c.status = 'removed' AND EXISTS (
            SELECT 1 FROM comments r WHERE r.parent_id = c.id AND r.status = 'visible'
          ))
        )`
      : sql`c.parent_id = scope.id AND c.status = 'visible' AND (${activeComment})`;
    const after = cursor
      ? sql`AND (c.created_at, c.id) > (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    // Cùng một snapshot cho trạng thái luồng và trang bình luận, kể cả trang trống.
    const rows = await this.#db.execute<{
      scopeId: string;
      item: CommentRow | null;
    }>(sql`
      WITH scope AS (${scope})
      SELECT scope.id AS "scopeId", row_to_json(item) AS item
      FROM scope JOIN posts p ON p.id = scope.post_id
      LEFT JOIN LATERAL (
        SELECT ${projection(actor, this.#roundingMinutes())}
        FROM comments c ${references}
        WHERE ${inThread} AND (${commentBlockCondition(viewer)}) ${after}
        ORDER BY c.created_at, c.id LIMIT ${limit}
      ) item ON true
      ORDER BY item."positionCreatedAt", item."positionId"
    `);
    const first = rows[0];
    if (!first) return undefined;
    const mentions = await this.#mentions?.read(
      this.#db,
      'comment',
      rows.flatMap(({ item }) =>
        item && !item.removed ? [item.positionId] : [],
      ),
      actor,
    );
    return {
      scopeId: first.scopeId,
      rows: rows.flatMap(({ item }) =>
        item
          ? [
              {
                comment: mapComment({
                  ...item,
                  mentions: mentions?.get(item.positionId),
                }),
                position: {
                  id: item.positionId,
                  createdAt: item.positionCreatedAt,
                },
              },
            ]
          : [],
      ),
    };
  }

  async create(actor: string, id: string, draft: CommentDraft) {
    const match = matchPostId(id);
    if (!match) return 'not_found';
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{
        id: string;
        anonymous: boolean;
        mine: boolean;
      }>(sql`
        SELECT p.id, p.anonymous, EXISTS (
          SELECT 1 FROM anonymous_authorship a
          WHERE a.content_type = 'post' AND a.content_id = p.id AND a.user_id = ${actor}
        ) AS mine
        FROM posts p WHERE ${match} AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)}) FOR NO KEY UPDATE OF p
      `);
      if (!post) return 'not_found';
      let parentId = null;
      let replyToId = null;
      if (draft.parentId !== undefined) {
        const parentMatch = matchCommentId(draft.parentId);
        if (!parentMatch) return 'not_found';
        const [parent] = await tx.execute<{
          id: string;
          parent_id: string | null;
        }>(sql`
          SELECT c.id, c.parent_id FROM comments c
          WHERE ${parentMatch} AND (${commentBlockCondition(viewer)}) AND c.post_id = ${post.id} AND c.status = 'visible' AND (${activeComment})
          FOR NO KEY UPDATE OF c
        `);
        if (!parent) return 'not_found';
        parentId = parent.parent_id ?? parent.id;
        replyToId = parent.parent_id === null ? null : parent.id;
      }

      if (!post.anonymous && draft.anonymous) return 'invalid_request';
      const label =
        post.anonymous && post.mine
          ? 'post_author'
          : draft.anonymous
            ? 'alias'
            : null;
      if (!label && !draft.displayName) return 'invalid_request';
      let aliasNumber = null;
      if (label === 'alias') {
        // Khoá hàng bài viết giữ thứ tự cấp bí danh trong cùng confession.
        await tx.execute(sql`
          INSERT INTO confession_aliases (post_id, user_id, alias_number)
          SELECT ${post.id}, ${actor}, (
            SELECT greatest(
              (SELECT max(alias_number) FROM confession_aliases WHERE post_id = ${post.id}),
              (SELECT max(alias_number) FROM comments WHERE post_id = ${post.id}),
              0
            ) + 1
          )
          WHERE NOT EXISTS (
            SELECT 1 FROM confession_aliases WHERE post_id = ${post.id} AND user_id = ${actor}
          )
          ON CONFLICT (post_id, user_id) DO NOTHING
        `);
        const [alias] = await tx.execute<{ alias_number: number }>(sql`
          SELECT alias_number FROM confession_aliases WHERE post_id = ${post.id} AND user_id = ${actor}
        `);
        if (!alias) throw new Error('Không cấp được bí danh.');
        aliasNumber = alias.alias_number;
      }

      const [inserted] = await tx.execute<{ id: string }>(sql`
        INSERT INTO comments (post_id, parent_id, reply_to_id, anonymous, public_id,
          author_id, author_display_name, anonymous_label, alias_number, body)
        VALUES (${post.id}, ${parentId}, ${replyToId}, ${label !== null},
          ${label ? sql`gen_random_uuid()` : sql`NULL`}, ${label ? null : actor},
          ${label ? null : draft.displayName}, ${label}, ${aliasNumber}, ${draft.body})
        RETURNING id
      `);
      if (!inserted) throw new Error('Không tạo được bình luận.');
      if (label) {
        await tx.execute(sql`
          INSERT INTO anonymous_authorship (content_type, content_id, user_id)
          VALUES ('comment', ${inserted.id}, ${actor})
        `);
      }
      const [row] = await tx.execute<CommentRow>(sql`
        SELECT ${projection(actor, this.#roundingMinutes(), true)}
        FROM comments c JOIN posts p ON p.id = c.post_id ${references}
        WHERE c.id = ${inserted.id}
      `);
      if (!row) throw new Error('Không đọc được bình luận vừa tạo.');
      const subject = parentId
        ? contentActivitySubjects.reply
        : contentActivitySubjects.comment;
      await enqueue(
        tx,
        activityEvent(randomUUID(), subject, { id: row.id }, row.createdAt),
      );
      await this.#mentions?.save(tx, 'comment', inserted.id, actor, draft.body);
      const mentions = await this.#mentions?.read(
        tx,
        'comment',
        [inserted.id],
        actor,
      );
      return mapComment({ ...row, mentions: mentions?.get(inserted.id) });
    });
  }

  async edit(actor: string, id: string, body: string) {
    const match = matchCommentId(id);
    if (!match) return false;
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    return this.#db.transaction(async (tx) => {
      const [comment] = await tx.execute<{ id: string }>(sql`
        UPDATE comments c SET body = ${body}
        FROM posts p
        WHERE p.id = c.post_id AND p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})
          AND ${match} AND (${ownsComment(actor)})
          AND c.status = 'visible' AND (${activeComment})
        RETURNING c.id
      `);
      if (!comment) return false;
      await this.#mentions?.save(tx, 'comment', comment.id, actor, body, true);
      return true;
    });
  }

  async remove(actor: string, id: string) {
    const match = matchCommentId(id);
    if (!match) return false;
    return this.#db.transaction(async (tx) => {
      const [row] = await tx.execute<{ id: string }>(sql`
        UPDATE comments c SET status = 'removed', body = '', author_display_name = NULL,
          withdrawn_at = now(),
          hidden_at = NULL, hidden_by = NULL
        WHERE ${match} AND c.status <> 'removed' AND (${ownsComment(actor)})
        RETURNING c.id
      `);
      if (!row) return false;
      await tx.execute(sql`
        DELETE FROM anonymous_authorship WHERE content_type = 'comment' AND content_id = ${row.id}
      `);
      return true;
    });
  }

  async moderate(actor: string, id: string, hidden: boolean) {
    const match = matchCommentId(id);
    if (!match) return false;
    return this.#db.transaction(async (tx) => {
      const [row] = await tx.execute<{
        id: string;
        status: 'visible' | 'hidden';
      }>(sql`
        SELECT c.id, c.status FROM comments c WHERE ${match} AND c.status <> 'removed' FOR UPDATE
      `);
      if (!row) return false;
      const status = hidden ? 'hidden' : 'visible';
      if (row.status !== status) {
        await tx.execute(sql`
          UPDATE comments SET status = ${status},
            hidden_at = ${hidden ? sql`clock_timestamp()` : sql`NULL`},
            hidden_by = ${hidden ? actor : null} WHERE id = ${row.id}
        `);
      }
      return true;
    });
  }
}
