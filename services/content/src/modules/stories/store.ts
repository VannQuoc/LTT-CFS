import { randomUUID } from 'node:crypto';
import { mediaPostPublished, storyDraft, storyItem } from '@ltt/contracts';
import type { P1ProblemCode } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { lockMentionRecipient } from '../mentions/infrastructure/mentions.js';
import { activeContent } from '../moderation/infrastructure/visibility.js';
import type { AudienceLookup } from '../posts/infrastructure/audience.js';
import type { createMediaClient } from '../posts/infrastructure/media.js';

export class StoryFailure extends Error {
  readonly code: P1ProblemCode;
  constructor(code: P1ProblemCode) {
    super(code);
    this.code = code;
  }
}
type Viewer = Awaited<ReturnType<AudienceLookup>>;
type Draft = z.infer<typeof storyDraft>;
type Row = {
  id: string;
  userId: string;
  body: string;
  createdAt: string;
  expiresAt: string;
  seen: boolean;
};
type Limits = {
  hours: number;
  page: number;
  maximum: number;
  friends: number;
  text: number;
};
const projection = (
  viewer: string,
) => sql`p.id, p.author_id AS "userId", p.body,
  to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
  to_char(p.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
  EXISTS (SELECT 1 FROM story_viewers v WHERE v.post_id = p.id AND v.viewer_id = ${viewer}) AS seen`;

export function storyAccess(actor: string, blocked: string[]) {
  return sql`p.audience_key LIKE 'story:%'
    AND NOT (p.author_id = ANY(${sql.param(blocked)}::uuid[]))
    AND (p.author_id = ${actor} OR p.audience_key = 'story:everyone'
      OR EXISTS (SELECT 1 FROM story_close_friends f WHERE f.owner_user_id = p.author_id AND f.viewer_user_id = ${actor}))`;
}
const visible = (actor: string, state: Viewer) =>
  sql`p.status = 'visible' AND (${activeContent}) AND (${storyAccess(actor, state.blockedUserIds)})`;
const item = ({ id, body, createdAt, expiresAt, seen }: Row) =>
  storyItem.parse({
    ...(JSON.parse(body) as object),
    id,
    createdAt,
    expiresAt,
    seen,
  });

export class Stories {
  private readonly db: ServiceDatabase;
  private readonly audience: AudienceLookup;
  private readonly media: ReturnType<typeof createMediaClient>;
  private readonly limits: () => Limits;
  constructor(
    db: ServiceDatabase,
    audience: AudienceLookup,
    media: ReturnType<typeof createMediaClient>,
    limits: () => Limits,
  ) {
    this.db = db;
    this.audience = audience;
    this.media = media;
    this.limits = limits;
  }

  private async viewer(actor: string) {
    const state = await this.audience(actor);
    if (!state.accountId) throw new StoryFailure('p1.forbidden');
    return state;
  }

  async create(actor: string, draft: Draft) {
    const { hours, text, maximum } = this.limits();
    if (draft.overlay && [...draft.overlay.text].length > text)
      throw new StoryFailure('p1.invalid_request');
    if (draft.posterMediaId === draft.mediaId)
      throw new StoryFailure('p1.invalid_request');
    const viewer = await this.viewer(actor);
    return this.db.transaction(async (tx) => {
      await lockMentionRecipient(tx, actor);
      const [count] = await tx.execute<{ full: boolean }>(sql`
        SELECT (SELECT count(*) FROM posts p WHERE author_id = ${actor}
          AND audience_key LIKE 'story:%' AND (${activeContent})) >= ${maximum} AS full
        WHERE NOT EXISTS (SELECT 1 FROM erased_mention_recipients WHERE user_id = ${actor})
      `);
      if (!count || count.full) throw new StoryFailure('p1.forbidden');
      const [row] = await tx.execute<Row>(sql`
        INSERT INTO posts AS p (author_id, author_display_name, body, anonymous, audience_key, expires_at)
        VALUES (${actor}, ${viewer.accountId}, ${JSON.stringify({ ...draft, authorId: viewer.accountId })},
          false, ${'story:' + draft.audience}, statement_timestamp() + make_interval(hours => ${hours}))
        RETURNING ${projection(actor)}
      `);
      if (
        !row ||
        !(await this.media.reserveStory(
          actor,
          row.id,
          draft.mediaId,
          row.expiresAt,
          draft.posterMediaId,
        ))
      )
        throw new StoryFailure('p1.invalid_request');
      await tx.execute(
        sql`INSERT INTO post_attachments (post_id, position, media_id) VALUES (${row.id}, 0, ${draft.mediaId})`,
      );
      if (draft.posterMediaId)
        await tx.execute(
          sql`INSERT INTO post_attachments (post_id, position, media_id) VALUES (${row.id}, 1, ${draft.posterMediaId})`,
        );
      await tx.execute(
        sql`UPDATE posts SET media_revision = 1 WHERE id = ${row.id}`,
      );
      await enqueue(tx, {
        subject: mediaPostPublished,
        envelope: {
          event_id: randomUUID(),
          entity_id: row.id,
          version: 1,
          payload: {
            targetId: row.id,
            revision: 1,
            scope: 'story',
            expiresAt: row.expiresAt,
          },
        },
        trace: {},
      });
      return item(row);
    });
  }

  async read(actor: string, id: string) {
    const state = await this.viewer(actor);
    const [row] = await this.db.execute<Row>(sql`
      SELECT ${projection(actor)} FROM posts p WHERE p.id = ${id} AND (${visible(actor, state)})
    `);
    if (!row) throw new StoryFailure('p1.not_found');
    return { story: item(row), userId: row.userId };
  }

  async rings(actor: string, cursor?: string) {
    const state = await this.viewer(actor);
    const size = this.limits().page;
    const rows = await this.db.execute<{
      authorId: string;
      latestAt: string;
      unseen: boolean;
    }>(sql`
      SELECT p.body::jsonb->>'authorId' AS "authorId",
        to_char(max(p.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "latestAt",
        bool_or(v.viewer_id IS NULL AND p.author_id <> ${actor}) AS unseen
      FROM posts p LEFT JOIN story_viewers v ON v.post_id = p.id AND v.viewer_id = ${actor}
      WHERE CASE WHEN p.audience_key LIKE 'story:%'
        THEN (${visible(actor, state)}) AND (${cursor ?? null}::text IS NULL OR p.body::jsonb->>'authorId' > ${cursor ?? null})
        ELSE false END
      GROUP BY p.body::jsonb->>'authorId' ORDER BY "authorId" LIMIT ${size + 1}
    `);
    const items = rows.slice(0, size);
    return {
      items,
      nextCursor: rows.length > size ? items.at(-1)!.authorId : null,
    };
  }

  async byAuthor(actor: string, authorId: string) {
    const state = await this.viewer(actor);
    const rows = await this.db.execute<Row>(sql`
      SELECT ${projection(actor)} FROM posts p WHERE CASE WHEN p.audience_key LIKE 'story:%'
        THEN (${visible(actor, state)}) AND p.body::jsonb->>'authorId' = ${authorId}
        ELSE false END
      ORDER BY p.created_at, p.id LIMIT ${this.limits().maximum}
    `);
    return { items: rows.map(item) };
  }

  async markViewed(actor: string, id: string) {
    const state = await this.viewer(actor);
    const result = await this.db.transaction(async (tx) => {
      await lockMentionRecipient(tx, actor);
      const [row] = await tx.execute<{ own: boolean }>(sql`
        SELECT p.author_id = ${actor} AS own FROM posts p WHERE p.id = ${id} AND (${visible(actor, state)})
          AND NOT EXISTS (SELECT 1 FROM erased_mention_recipients WHERE user_id = ${actor})
        FOR KEY SHARE OF p
      `);
      if (!row) return false;
      if (!row.own)
        await tx.execute(sql`
        INSERT INTO story_viewers (post_id, viewer_id) VALUES (${id}, ${actor}) ON CONFLICT DO NOTHING
      `);
      return true;
    });
    if (!result) throw new StoryFailure('p1.not_found');
    return {};
  }

  async viewers(actor: string, id: string, cursor?: string) {
    const { userId } = await this.read(actor, id);
    if (userId !== actor) throw new StoryFailure('p1.not_found');
    const size = this.limits().page;
    const rows = await this.db.execute<{
      userId: string;
      viewedAt: string;
    }>(sql`
      SELECT viewer_id AS "userId",
        to_char(viewed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "viewedAt"
      FROM story_viewers v JOIN posts p ON p.id = v.post_id
      WHERE p.id = ${id} AND (${activeContent})
        AND (${cursor ?? null}::uuid IS NULL OR viewer_id > ${cursor ?? null})
      ORDER BY viewer_id LIMIT ${size + 1}
    `);
    const items = rows.slice(0, size);
    return {
      items,
      nextCursor: rows.length > size ? items.at(-1)!.userId : null,
    };
  }

  checkFriendsLimit(ids: string[]) {
    if (ids.length > this.limits().friends)
      throw new StoryFailure('p1.invalid_request');
  }
  async setFriends(actor: string, users: string[]) {
    if (users.length > this.limits().friends || users.includes(actor))
      throw new StoryFailure('p1.invalid_request');
    const state = await this.viewer(actor);
    if (users.some((id) => state.blockedUserIds.includes(id)))
      throw new StoryFailure('p1.forbidden');
    await this.db.transaction(async (tx) => {
      for (const id of [...new Set([actor, ...users])].sort())
        await lockMentionRecipient(tx, id);
      const [erased] =
        await tx.execute(sql`SELECT 1 FROM erased_mention_recipients
        WHERE user_id = ANY(${sql.param([actor, ...users])}::uuid[])`);
      if (erased) throw new StoryFailure('p1.forbidden');
      await tx.execute(
        sql`DELETE FROM story_close_friends WHERE owner_user_id = ${actor}`,
      );
      if (users.length)
        await tx.execute(sql`INSERT INTO story_close_friends (owner_user_id, viewer_user_id)
        SELECT ${actor}, id FROM unnest(${sql.param([...new Set(users)])}::uuid[]) AS item(id)`);
    });
    return {};
  }

  async friends(actor: string) {
    const { blockedUserIds } = await this.viewer(actor);
    const rows = await this.db.execute<{ id: string }>(sql`
      SELECT viewer_user_id AS id FROM story_close_friends WHERE owner_user_id = ${actor}
        AND NOT (viewer_user_id = ANY(${sql.param(blockedUserIds)}::uuid[])) ORDER BY viewer_user_id
    `);
    return { userIds: rows.map(({ id }) => id) };
  }

  async asset(actor: string, id: string) {
    const { story } = await this.read(actor, id);
    return this.media.storyAsset(story.id, story.mediaId, story.posterMediaId);
  }
}
