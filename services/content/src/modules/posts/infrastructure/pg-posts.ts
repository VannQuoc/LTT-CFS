import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  confessionId,
  contentActivitySubjects,
  hashtagMaxLength,
  mediaPostPublished,
  postId,
} from '@ltt/contracts';
import {
  activeComment,
  activePost,
  publicSlicePost,
  unexpiredPost,
} from '../../moderation/infrastructure/visibility.js';
import { enqueue, sql, textSearch } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { InvalidPostMedia } from '../application/posts.js';
import type { Mentions } from '../../mentions/infrastructure/mentions.js';
import { lockMentionRecipient } from '../../mentions/infrastructure/mentions.js';
import { hashtagKey, parseHashtags } from '../domain/hashtags.js';
import type { createMediaClient } from './media.js';
import type { PagePostWrite, PostStore } from '../application/posts.js';
import type {
  Draft,
  Post,
  PostPlacement,
  PostPosition,
  PostStatus,
} from '../domain/post.js';
import {
  commentBlockCondition,
  postAudienceCondition,
  publicViewer,
} from './audience.js';
import type { AudienceLookup } from './audience.js';

// UUID nil giữ kết quả so sánh của image cũ là boolean. Bản thu gọn sau sẽ dùng NULL.
const anonymousAuthorPlaceholder = '00000000-0000-0000-0000-000000000000';

type PostRow = Omit<Post, 'author'> & {
  authorId: string | null;
  authorDisplayName: string | null;
  audience_key: string;
  scope_id: string | null;
  space_id: string | null;
  confession_number: number | null;
};

type ListedPostRow = PostRow & {
  positionId: string;
  positionCreatedAt: string;
};

export function publicPostIdSql() {
  return sql`coalesce(p.public_id, p.id)`;
}

function projection(roundingMinutes: number) {
  return sql`${publicPostIdSql()} AS id, p.body, p.anonymous, p.status,
    to_char(p.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
    to_char((CASE WHEN p.anonymous THEN date_bin(
      make_interval(mins => ${roundingMinutes}::integer),
      p.created_at,
      TIMESTAMPTZ '2000-01-01 00:00:00+00'
    ) ELSE p.created_at END) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt",
    CASE WHEN NOT p.anonymous THEN coalesce(p.author_account_id, p.author_id) END AS "authorId",
    CASE WHEN NOT p.anonymous THEN p.author_display_name END AS "authorDisplayName",
    p.audience_key, p.scope_id, p.space_id, p.confession_number`;
}

const hashtagProjection = sql`(SELECT jsonb_agg(
  jsonb_build_object('key', h.tag_key, 'display', h.display) ORDER BY h.ordinal)
  FROM post_hashtags h WHERE h.post_id = p.id) AS hashtags`;

type PostCollection =
  | { kind: 'following' }
  | { kind: 'saved' }
  | { kind: 'tag'; key: string }
  | { kind: 'profile'; accountId: string; ownerId: string | null };

async function writeHashtags(
  tx: DbSession,
  id: string,
  tags: ReturnType<typeof parseHashtags>,
) {
  if (!tags.length) return;
  const data = tags.map(
    ({ key, display }, ordinal) =>
      sql`(${key}, ${display}, ${ordinal}::integer)`,
  );
  await tx.execute(sql`
    INSERT INTO post_hashtags (post_id, tag_key, display, ordinal, created_at)
    SELECT p.id, t.key, t.display, t.ordinal, p.created_at
    FROM posts p CROSS JOIN (VALUES ${sql.join(data, sql`, `)}) AS t(key, display, ordinal)
    WHERE p.id = ${id}
  `);
}

export function matchPostId(id: string) {
  if (confessionId.safeParse(id).success)
    return sql`p.public_id = ${id} AND p.anonymous`;
  if (postId.safeParse(id).success)
    return sql`p.id = ${id} AND NOT p.anonymous`;
  return undefined;
}

function mapPost(row: PostRow): Post {
  const space = row.space_id ? { spaceId: row.space_id } : {};
  const audience: Post['audience'] = row.scope_id
    ? row.audience_key.startsWith('school:')
      ? { kind: 'school', schoolId: row.scope_id, ...space }
      : {
          kind: row.audience_key.endsWith(':public')
            ? 'group-public'
            : 'group-members',
          groupId: row.scope_id,
          ...space,
        }
    : row.audience_key.startsWith('followers:')
      ? { kind: 'followers' }
      : undefined;
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt,
    ...(row.expiresAt && { expiresAt: row.expiresAt }),
    anonymous: row.anonymous,
    status: row.status,
    mine: row.mine,
    ...(row.saved !== undefined && { saved: row.saved }),
    commentCount: row.commentCount ?? 0,
    ...(row.confession_number !== null && {
      confessionNumber: row.confession_number,
    }),
    ...(audience && { audience }),
    ...(row.mentions?.length && { mentions: row.mentions }),
    ...(row.hashtags?.length && { hashtags: row.hashtags }),
    ...(row.mediaIds?.length && { mediaIds: row.mediaIds }),
    author:
      !row.anonymous && row.authorId && row.authorDisplayName
        ? { id: row.authorId, displayName: row.authorDisplayName }
        : null,
  };
}

function pageWrite(actor: string, page: PagePostWrite) {
  return sql`NOT p.anonymous AND p.author_account_id = ${page.accountId}
    AND (${!page.ownOnly} OR p.actor_user_id = ${actor})`;
}

function personalWrite(actor: string) {
  return sql`p.author_account_id IS NULL AND CASE WHEN p.anonymous THEN EXISTS (
    SELECT 1 FROM anonymous_authorship a
    WHERE a.content_type = 'post' AND a.content_id = p.id AND a.user_id = ${actor}
  ) ELSE p.author_id = ${actor} END`;
}

export async function publishPostMedia(tx: DbSession, postId: string) {
  const [post] = await tx.execute<{
    target: string;
    revision: number;
    scope: string;
    expiresAt: string | null;
  }>(sql`
    UPDATE posts p SET media_revision = media_revision + 1 WHERE p.id = ${postId}
      AND EXISTS (SELECT 1 FROM post_attachments a WHERE a.post_id = p.id)
    RETURNING coalesce(p.public_id, p.id) AS target, media_revision AS revision,
      to_char(p.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt",
      CASE WHEN p.status = 'visible' AND p.moderation_hidden_at IS NULL
        AND p.moderation_removed_at IS NULL
        THEN CASE WHEN p.audience_key LIKE 'story:%' THEN 'story'
          WHEN p.expires_at IS NOT NULL THEN 'ephemeral'
          WHEN p.audience_key = 'public' THEN 'public' ELSE 'private' END
        ELSE 'hidden' END AS scope
  `);
  if (post)
    await enqueue(tx, {
      subject: mediaPostPublished,
      envelope: {
        event_id: randomUUID(),
        entity_id: post.target,
        version: post.revision,
        payload: {
          targetId: post.target,
          revision: post.revision,
          scope: post.scope,
          expiresAt: post.expiresAt,
        },
      },
      trace: {},
    });
}

export class PgPosts implements PostStore {
  readonly #db: ServiceDatabase;
  readonly #roundingMinutes: () => number;
  readonly #mentions: Mentions | undefined;
  readonly #audience: AudienceLookup | undefined;
  readonly #hashtagLimit: () => number;
  readonly #expiryHours:
    | ((
        choice: NonNullable<Draft['expiry']>,
        actor: string,
        school?: string,
      ) => number | Promise<number>)
    | undefined;

  private readonly media:
    Pick<ReturnType<typeof createMediaClient>, 'reserve'> | undefined;

  constructor(
    db: ServiceDatabase,
    roundingMinutes: () => number,
    media?: Pick<ReturnType<typeof createMediaClient>, 'reserve'>,
    mentions?: Mentions,
    audience?: AudienceLookup,
    hashtagLimit: () => number = () => 0,
    expiryHours?: (
      choice: NonNullable<Draft['expiry']>,
      actor: string,
      school?: string,
    ) => number | Promise<number>,
  ) {
    this.#db = db;
    this.media = media;
    this.#mentions = mentions;
    this.#audience = audience;
    this.#roundingMinutes = roundingMinutes;
    this.#hashtagLimit = hashtagLimit;
    this.#expiryHours = expiryHours;
  }

  async create(
    actor: string,
    post: Draft,
    displayName: string | null,
    accountId?: string,
    placement?: PostPlacement,
  ) {
    const roundingMinutes = this.#roundingMinutes();
    const hours = post.expiry
      ? await this.#expiryHours?.(
          post.expiry,
          actor,
          placement?.schoolId ?? undefined,
        )
      : undefined;
    if (post.expiry && !hours) throw new InvalidPostMedia();
    const hashtags = parseHashtags(
      post.body,
      this.#hashtagLimit(),
      hashtagMaxLength,
    );
    const insert = (number: number | null) => sql`
      INSERT INTO posts AS p (author_id, body, anonymous, author_display_name,
        author_account_id, actor_user_id, audience_key, scope_type, scope_id, space_id,
        school_id, confession_number, expires_at)
      VALUES (${post.anonymous ? anonymousAuthorPlaceholder : (accountId ?? actor)},
        ${post.body}, ${post.anonymous}, ${post.anonymous ? null : displayName},
        ${accountId ?? null}, ${accountId ? actor : null}, ${placement?.key ?? 'public'},
        ${placement?.scopeType ?? null}, ${placement?.scopeId ?? null}, ${placement?.spaceId ?? null},
        ${placement?.schoolId ?? null}, ${number},
        CASE WHEN ${hours ?? null}::integer IS NOT NULL
          THEN statement_timestamp() + make_interval(hours => ${hours ?? null}) END)
    `;
    const returning = sql`RETURNING ${projection(roundingMinutes)}, ${!accountId}::boolean AS mine`;
    if (
      !this.#mentions &&
      !post.anonymous &&
      !post.mediaIds?.length &&
      !hashtags.length
    ) {
      const [row] = await this.#db.execute<PostRow>(
        sql`${insert(null)} ${returning}`,
      );
      if (!row) throw new Error('Không tạo được bài.');
      return mapPost(row);
    }
    return this.#db.transaction(async (tx) => {
      const [counter] =
        post.anonymous && placement?.schoolId
          ? await tx.execute<{ last_number: number }>(sql`
            INSERT INTO confession_counters AS counter (school_id, last_number)
            VALUES (${placement.schoolId}, 1)
            ON CONFLICT (school_id) DO UPDATE SET last_number = counter.last_number + 1
            RETURNING last_number
          `)
          : [];
      const [row] = await tx.execute<PostRow & { internalId: string }>(
        sql`${insert(counter?.last_number ?? null)} ${returning}, p.id AS "internalId"`,
      );
      if (!row) throw new Error('Không tạo được bài.');
      await writeHashtags(tx, row.internalId, hashtags);
      if (post.anonymous)
        await tx.execute(sql`
        INSERT INTO anonymous_authorship (content_type, content_id, user_id)
        VALUES ('post', ${row.internalId}, ${actor})
      `);
      if (post.mediaIds?.length) {
        if (
          !this.media ||
          !(row.expiresAt
            ? await this.media.reserve(
                actor,
                row.id,
                post.mediaIds,
                row.expiresAt,
              )
            : await this.media.reserve(actor, row.id, post.mediaIds))
        )
          throw new InvalidPostMedia();
        for (const [position, id] of post.mediaIds.entries())
          await tx.execute(sql`INSERT INTO post_attachments(post_id, position, media_id)
            VALUES (${row.internalId}, ${position}, ${id})`);
        await publishPostMedia(tx, row.internalId);
      }
      await this.#mentions?.save(tx, 'post', row.internalId, actor, post.body);
      const mentions = await this.#mentions?.read(
        tx,
        'post',
        [row.internalId],
        actor,
      );
      return mapPost({
        ...row,
        mediaIds: post.mediaIds,
        mentions: mentions?.get(row.internalId),
        hashtags,
      });
    });
  }

  async list(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
    status?: PostStatus,
    viewerScoped = this.#audience !== undefined,
    id?: string,
    collection?: PostCollection,
  ) {
    const match = id === undefined ? sql`` : matchPostId(id);
    if (!match) return [];
    const byId = id === undefined ? sql`` : sql`AND (${match})`;
    const viewer = viewerScoped
      ? ((await this.#audience?.(actor)) ?? publicViewer)
      : publicViewer;
    const visible = viewerScoped
      ? sql`(${activePost}) AND (${postAudienceCondition(viewer)})`
      : sql`(${publicSlicePost}) AND p.audience_key = 'public'`;
    const byStatus = status ? sql`AND p.status = ${status}` : sql``;
    const saved = collection?.kind === 'saved';
    const joined = sql`${saved ? sql`JOIN` : sql`LEFT JOIN`}
      saved_posts s ON s.post_id = p.id AND s.user_id = ${actor}`;
    const tagged =
      collection?.kind === 'tag'
        ? sql`AND EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag_key = ${collection.key})`
        : sql``;
    const authored =
      collection?.kind === 'profile'
        ? sql`AND NOT p.anonymous AND (
          p.author_account_id = ${collection.accountId}
          OR (p.author_account_id IS NULL AND p.author_id = ${collection.ownerId})
        )`
        : sql``;
    const following =
      collection?.kind === 'following'
        ? sql`AND NOT p.anonymous AND (
          p.author_account_id = ANY(${sql.param(viewer.followingAccountIds ?? [])}::uuid[])
          OR (p.author_account_id IS NULL AND p.author_id = ANY(${sql.param(viewer.followingUserIds ?? [])}::uuid[])))`
        : sql``;
    const positionAt = saved ? sql`s.saved_at` : sql`p.created_at`;
    const before = cursor
      ? sql`AND (${positionAt}, p.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : sql``;
    const rows = await this.#db.execute<ListedPostRow>(sql`
      SELECT ${projection(this.#roundingMinutes())}, ${hashtagProjection},
        s.post_id IS NOT NULL AS saved,
        p.id AS "positionId",
        (SELECT count(*)::integer FROM comments c WHERE c.post_id = p.id
          AND c.status = 'visible' AND (${activeComment}) AND (${commentBlockCondition(viewer)})) AS "commentCount",
        ARRAY(SELECT a.media_id FROM post_attachments a WHERE a.post_id = p.id ORDER BY a.position) AS "mediaIds",
        to_char(${positionAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "positionCreatedAt",
        CASE WHEN p.anonymous THEN a.user_id IS NOT NULL ELSE p.author_account_id IS NULL AND p.author_id = ${actor} END AS mine
      FROM posts p ${joined}
      LEFT JOIN anonymous_authorship a
        ON a.content_type = 'post' AND a.content_id = p.id AND a.user_id = ${actor}
      WHERE (${visible}) ${byId} ${byStatus} ${tagged} ${authored} ${following} ${before}
      ORDER BY ${positionAt} DESC, p.id DESC LIMIT ${limit}
    `);
    const mentions = await this.#mentions?.read(
      this.#db,
      'post',
      rows.map((row) => row.positionId),
      actor,
    );
    return rows.map((row) => ({
      post: mapPost({ ...row, mentions: mentions?.get(row.positionId) }),
      position: { id: row.positionId, createdAt: row.positionCreatedAt },
    }));
  }

  listFollowing(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
  ) {
    return this.list(actor, cursor, limit, 'visible', true, undefined, {
      kind: 'following',
    });
  }

  async read(actor: string, id: string) {
    return (await this.list(actor, undefined, 1, 'visible', true, id))[0]?.post;
  }

  async guestPreview(
    id: string,
    confessionEnabled: (school: string) => boolean,
  ) {
    const match = matchPostId(id);
    if (!match) return;
    const [row] = await this.#db.execute<
      PostRow & { schoolId: string | null }
    >(sql`
      SELECT ${projection(this.#roundingMinutes())}, p.school_id AS "schoolId"
      FROM posts p WHERE (${match}) AND (${publicSlicePost}) AND p.status = 'visible'
        AND p.audience_key = 'public'
    `);
    if (
      !row ||
      (row.anonymous &&
        (!row.schoolId ||
          !row.confession_number ||
          !confessionEnabled(row.schoolId)))
    )
      return;
    const post = mapPost(row);
    return {
      id: post.id,
      body: post.body,
      author: post.anonymous ? null : post.author,
      ...(post.confessionNumber !== undefined && {
        confessionNumber: post.confessionNumber,
      }),
    };
  }

  async guestProfilePosts(
    target: { accountId: string; ownerId: string | null },
    limit: number,
  ) {
    const rows = await this.#db.execute<{
      id: string;
      body: string;
      author: { id: string; displayName: string } | null;
    }>(sql`
      SELECT p.id, p.body,
        CASE WHEN p.author_display_name IS NOT NULL
          THEN jsonb_build_object('id', coalesce(p.author_account_id, p.author_id), 'displayName', p.author_display_name)
        END AS author
      FROM posts p WHERE (${publicSlicePost}) AND p.status = 'visible'
        AND p.audience_key = 'public' AND NOT p.anonymous
        AND (p.author_account_id = ${target.accountId}
          OR (p.author_account_id IS NULL AND p.author_id = ${target.ownerId}))
      ORDER BY p.created_at DESC, p.id DESC LIMIT ${limit}
    `);
    return rows;
  }

  listCollection(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
    collection: PostCollection,
  ) {
    return this.list(
      actor,
      cursor,
      limit,
      'visible',
      true,
      undefined,
      collection,
    );
  }

  async trending(actor: string, school: string, hours: number, limit: number) {
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    if (!viewer.keys.includes('school:' + school)) return;
    return this.#db.execute(sql`
      SELECT h.tag_key AS key,
        (array_agg(h.display ORDER BY p.created_at, p.id))[1] AS display,
        count(*)::integer AS count
      FROM posts p JOIN post_hashtags h ON h.post_id = p.id
      WHERE p.school_id = ${school} AND p.status = 'visible'
        AND p.created_at >= now() - make_interval(hours => ${hours})
        AND (${activePost}) AND (${postAudienceCondition(viewer)})
      GROUP BY h.tag_key ORDER BY count DESC, h.tag_key LIMIT ${limit}
    `);
  }

  async setSaved(actor: string, id: string, save: boolean) {
    const match = matchPostId(id);
    if (!match) return false;
    if (!save) {
      await this.#db.execute(sql`
        DELETE FROM saved_posts s USING posts p
        WHERE s.post_id = p.id AND s.user_id = ${actor} AND (${match})
      `);
      return true;
    }
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{ id: string }>(sql`
        SELECT p.id FROM posts p WHERE (${match}) AND p.status = 'visible'
          AND (${activePost}) AND (${postAudienceCondition(viewer)}) FOR KEY SHARE
      `);
      if (!post) return false;
      await lockMentionRecipient(tx, actor);
      const [saved] = await tx.execute(sql`
        INSERT INTO saved_posts (user_id, post_id)
        SELECT ${actor}::uuid, ${post.id}::uuid
        WHERE NOT EXISTS (SELECT 1 FROM erased_mention_recipients WHERE user_id = ${actor})
        ON CONFLICT (user_id, post_id) DO UPDATE SET saved_at = saved_posts.saved_at
        RETURNING post_id
      `);
      return Boolean(saved);
    });
  }

  async search(actor: string, query: string, limit: number) {
    const viewer = (await this.#audience?.(actor)) ?? publicViewer;
    const { matches, rank } = textSearch(sql`p.body`, query);
    const tag = hashtagKey(query.replace(/^#/u, ''));
    const tagged = sql`EXISTS (SELECT 1 FROM post_hashtags h WHERE h.post_id = p.id AND h.tag_key = ${tag})`;
    const rows = await this.#db.execute<PostRow>(sql`
      SELECT ${projection(this.#roundingMinutes())}, ${hashtagProjection},
        false AS mine, s.post_id IS NOT NULL AS saved
      FROM posts p
      LEFT JOIN saved_posts s ON s.post_id = p.id AND s.user_id = ${actor}
      WHERE p.status = 'visible' AND (${activePost}) AND (${postAudienceCondition(viewer)})
        AND (${matches} OR ${tagged})
      ORDER BY ${tagged} DESC, ${rank}, p.created_at DESC, p.id DESC LIMIT ${limit}
    `);
    return rows.map(mapPost);
  }

  async edit(actor: string, id: string, body: string, page?: PagePostWrite) {
    const match = matchPostId(id);
    if (!match) return false;
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{
        id: string;
        actorId: string | null;
      }>(sql`
        UPDATE posts p SET body = ${body}
        WHERE ${match} AND ${page ? pageWrite(actor, page) : personalWrite(actor)}
          AND ${unexpiredPost} AND p.audience_key NOT LIKE 'story:%'
          AND p.withdrawn_at IS NULL AND p.erased_at IS NULL AND p.moderation_removed_at IS NULL
        RETURNING p.id, CASE WHEN p.author_account_id IS NULL THEN ${actor}::uuid
          ELSE p.actor_user_id END AS "actorId"
      `);
      if (!post) return false;
      await tx.execute(
        sql`DELETE FROM post_hashtags WHERE post_id = ${post.id}`,
      );
      await writeHashtags(
        tx,
        post.id,
        parseHashtags(body, this.#hashtagLimit(), hashtagMaxLength),
      );
      await this.#mentions?.save(tx, 'post', post.id, post.actorId, body, true);
      return true;
    });
  }

  async remove(actor: string, id: string, page?: PagePostWrite) {
    const match = matchPostId(id);
    if (!match) return false;
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{ id: string; public_id: string }>(sql`
      UPDATE posts p SET withdrawn_at = now(), body = 'Bài viết không còn tồn tại',
        status = 'hidden', hidden_at = now(), hidden_by = ${anonymousAuthorPlaceholder}
      WHERE ${match}
        AND p.withdrawn_at IS NULL AND p.erased_at IS NULL
        AND p.audience_key NOT LIKE 'story:%'
        AND (${page ? pageWrite(actor, page) : personalWrite(actor)})
      RETURNING p.id, coalesce(p.public_id, p.id) AS public_id
    `);
      if (!post) return false;
      await enqueue(
        tx,
        activityEvent(randomUUID(), contentActivitySubjects.post_deleted, {
          id: post.public_id,
        }),
      );
      await tx.execute(sql`DELETE FROM anonymous_authorship
        WHERE (content_type = 'post' AND content_id = ${post.id})
          OR (content_type = 'comment' AND content_id IN (
            SELECT id FROM comments WHERE post_id = ${post.id}))`);
      await tx.execute(
        sql`DELETE FROM confession_aliases WHERE post_id = ${post.id}`,
      );
      await tx.execute(sql`DELETE FROM reactions
        WHERE (target_type = 'post' AND target_id = ${post.id})
          OR (target_type = 'comment' AND target_id IN (
            SELECT id FROM comments WHERE post_id = ${post.id}))`);
      return true;
    });
  }

  async moderate(actor: string, id: string, hidden: boolean) {
    const match = matchPostId(id);
    if (!match) return false;
    return this.#db.transaction(async (tx) => {
      const [post] = await tx.execute<{ id: string; status: PostStatus }>(sql`
        SELECT p.id, p.status FROM posts p WHERE ${match} AND ${unexpiredPost}
          AND p.audience_key NOT LIKE 'story:%' AND p.withdrawn_at IS NULL AND p.erased_at IS NULL FOR UPDATE
      `);
      if (!post) return false;
      const next = hidden ? 'hidden' : 'visible';
      if (post.status !== next) {
        const stamp = hidden ? sql`clock_timestamp()` : sql`NULL`;
        await tx.execute(sql`
          UPDATE posts SET status = ${next}, hidden_at = ${stamp},
            hidden_by = ${hidden ? actor : null} WHERE id = ${post.id}
        `);
        await publishPostMedia(tx, post.id);
      }
      return true;
    });
  }

  async counts() {
    const [row] = await this.#db.execute<
      Awaited<ReturnType<PostStore['counts']>>
    >(sql`
      SELECT count(*)::float8 AS posts,
        (count(*) FILTER (WHERE created_at >=
          date_trunc('day', statement_timestamp(), 'Asia/Ho_Chi_Minh')))::float8 AS "postsToday",
        (count(*) FILTER (WHERE status = 'hidden'))::float8 AS "hiddenPosts"
      FROM posts p WHERE ${unexpiredPost} AND p.withdrawn_at IS NULL AND p.erased_at IS NULL
    `);
    if (!row) throw new Error('Không đọc được số bài.');
    return row;
  }
}
