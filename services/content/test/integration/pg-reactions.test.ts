import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { reactionSummaries, reactionSummary } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, beforeEach, expect, it } from 'vitest';
import { PgComments } from '../../src/modules/comments/infrastructure/pg-comments.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';
import { registerReactionRoutes } from '../../src/modules/reactions/http/routes.js';
import { PgReactions } from '../../src/modules/reactions/infrastructure/pg-reactions.js';

const owner = randomUUID();
const actor = randomUUID();
const another = randomUUID();
const base = '/internal/v1/content';
const kinds = ['like', 'love', 'haha'];
let allowedKinds = kinds;
let db: ServiceDatabase;
let posts: PgPosts;
let comments: PgComments;
let app: Awaited<ReturnType<typeof createServiceApp>>;

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(async () => {
      await postgres.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 8,
      maxWaiting: 32,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    for (const file of [
      '0000_posts.sql',
      '0001_anonymous_authorship.sql',
      '0002_comments.sql',
      '0003_reactions.sql',
      '0004_user_erasure.sql',
      '0005_moderation_evidence.sql',
      '0006_notification_activity.sql',
      '0007_media.sql',
      '0008_act_as.sql',
      '0010_post_audiences.sql',
      '0011_post_discovery.sql',
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${file}`, import.meta.url),
        'utf8',
      );
      await db.transaction(async (tx) => {
        await tx.execute(sql.raw(migration));
      });
    }
    posts = new PgPosts(db, () => 60);
    comments = new PgComments(db, () => 60);
    app = await createServiceApp(
      {
        routes(server) {
          registerReactionRoutes(server, {
            store: new PgReactions(db),
            limits: () => ({ kinds: allowedKinds, maxBatch: 50 }),
            verifyService: async (token) =>
              token === 'gateway' ? 'gateway' : undefined,
            verifyAccess: async (token) => ({ userId: token }),
          });
        },
        async initialize() {},
        async isReady() {
          return true;
        },
        async stop() {},
        async close() {},
      },
      createLogger('silent'),
    );
    cleanup.defer(() => app.close());
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

beforeEach(() => {
  allowedKinds = kinds;
});

const headers = (user: string) => ({
  'x-service-token': 'gateway',
  authorization: 'Bearer ' + user,
});
const post = (anonymous = false) =>
  posts.create(
    owner,
    { body: 'Bài viết', anonymous },
    anonymous ? null : 'Chủ bài',
  );

async function comment(postId: string, anonymous = false) {
  const row = await comments.create(actor, postId, {
    body: 'Bình luận',
    anonymous,
    displayName: 'Tên hiển thị',
  });
  if (typeof row === 'string') throw new Error(row);
  return row;
}

function change(
  target: 'posts' | 'comments',
  id: string,
  kind: string | null,
  user = actor,
) {
  return app.server.inject({
    method: kind === null ? 'DELETE' : 'PUT',
    url: `${base}/${target}/${id}/reaction`,
    headers: headers(user),
    ...(kind !== null && { payload: { kind } }),
  });
}

async function batch(
  query: { posts?: string; comments?: string },
  user = actor,
) {
  const res = await app.server.inject({
    url: `${base}/reactions?${new URLSearchParams(query)}`,
    headers: headers(user),
  });
  expect(res.statusCode).toBe(200);
  return reactionSummaries.parse(res.json()).items;
}

it('đổi loại trên cùng một hàng, giữ thời gian khi thả lại và xóa lặp', async () => {
  const { id } = await post();
  const stored = () =>
    db.execute(sql`
    SELECT kind, created_at::text, updated_at::text FROM reactions
    WHERE target_type = 'post' AND target_id = ${id}`);
  const first = await change('posts', id, 'like');
  expect(first.statusCode).toBe(200);
  expect(reactionSummary.parse(first.json())).toEqual({
    target: 'post',
    id,
    counts: { like: 1 },
    total: 1,
    mine: 'like',
  });
  const [before] = await stored();
  const updated = await change('posts', id, 'love');
  expect(updated.statusCode).toBe(200);
  expect(reactionSummary.parse(updated.json())).toEqual({
    target: 'post',
    id,
    counts: { love: 1 },
    total: 1,
    mine: 'love',
  });
  const rows = await stored();
  expect(rows).toEqual([
    {
      kind: 'love',
      created_at: before?.created_at,
      updated_at: expect.any(String),
    },
  ]);
  expect(rows[0]?.updated_at).not.toBe(before?.updated_at);
  expect((await change('posts', id, 'love')).statusCode).toBe(200);
  expect(await stored()).toEqual(rows);

  for (let repeat = 0; repeat < 2; repeat++) {
    const cleared = await change('posts', id, null);
    expect(cleared.statusCode).toBe(200);
    expect(reactionSummary.parse(cleared.json())).toEqual({
      target: 'post',
      id,
      counts: {},
      total: 0,
      mine: null,
    });
  }
  expect(await stored()).toEqual([]);
});

it('đếm ba người và chỉ trả loại của người đọc trong danh sách cấu hình hiện tại', async () => {
  const { id } = await comment((await post()).id);
  for (const [user, kind] of [
    [actor, 'like'],
    [owner, 'love'],
    [another, 'like'],
  ] as const)
    expect((await change('comments', id, kind, user)).statusCode).toBe(200);
  for (const [user, mine] of [
    [actor, 'like'],
    [owner, 'love'],
    [another, 'like'],
    [randomUUID(), null],
  ] as const)
    expect(await batch({ comments: id }, user)).toEqual([
      { target: 'comment', id, counts: { like: 2, love: 1 }, total: 3, mine },
    ]);

  allowedKinds = ['like'];
  expect(await batch({ comments: id }, owner)).toEqual([
    { target: 'comment', id, counts: { like: 2 }, total: 2, mine: null },
  ]);
  expect((await change('comments', id, 'love', owner)).statusCode).toBe(400);
  const result = await change('comments', id, null, owner);
  expect(result.statusCode).toBe(200);
  expect(result.json()).toEqual({
    target: 'comment',
    id,
    counts: { like: 2 },
    total: 2,
    mine: null,
  });
  expect(await batch({ comments: id }, another)).toEqual([
    { target: 'comment', id, counts: { like: 2 }, total: 2, mine: 'like' },
  ]);
});

it('từ chối thả và xóa cảm xúc khi đối tượng không còn hiển thị', async () => {
  const hiddenPost = await post();
  const visibleOnHidden = await comment(hiddenPost.id);
  const visiblePost = await post();
  const hidden = await comment(visiblePost.id);
  const removed = await comment(visiblePost.id);
  const deleted = await post();
  expect(await posts.moderate(owner, hiddenPost.id, true)).toBe(true);
  expect(await comments.moderate(owner, hidden.id, true)).toBe(true);
  expect(await comments.remove(actor, removed.id)).toBe(true);
  expect(await posts.remove(owner, deleted.id)).toBe(true);
  for (const [target, id] of [
    ['posts', hiddenPost.id],
    ['posts', deleted.id],
    ['comments', visibleOnHidden.id],
    ['comments', hidden.id],
    ['comments', removed.id],
  ] as const) {
    for (const kind of ['like', null]) {
      const result = await change(target, id, kind);
      expect(result.statusCode).toBe(404);
      expect(result.json()).toMatchObject({ code: 'p1.not_found' });
    }
  }
});

it('trộn bài và bình luận theo thứ tự, bỏ ID không thấy và chỉ dùng ID v4 của bình luận ẩn danh', async () => {
  const first = await post();
  const hiddenPost = await post();
  const confession = await post(true);
  const named = await comment(first.id);
  const anonymous = await comment(confession.id, true);
  const hidden = await comment(hiddenPost.id);
  await posts.moderate(owner, hiddenPost.id, true);
  const [hiddenIds] = await db.execute<{
    comment_id: string;
    post_id: string;
    post_public_id: string;
  }>(sql`
    SELECT c.id AS comment_id, p.id AS post_id, p.public_id AS post_public_id
    FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.public_id = ${anonymous.id}`);
  if (!hiddenIds) throw new Error('Thiếu ID của nội dung ẩn danh.');
  const {
    comment_id: internalCommentId,
    post_id: internalPostId,
    post_public_id: publicPostId,
  } = hiddenIds;

  expect((await change('comments', internalCommentId, 'like')).statusCode).toBe(
    404,
  );
  expect((await change('comments', internalCommentId, null)).statusCode).toBe(
    404,
  );
  const anonymousId = anonymous.id.toUpperCase();
  const changed = await change('comments', anonymousId, 'love');
  expect(changed.statusCode).toBe(200);
  expect(changed.json()).toEqual({
    target: 'comment',
    id: anonymousId,
    counts: { love: 1 },
    total: 1,
    mine: 'love',
  });
  expect((await change('posts', publicPostId, 'haha')).statusCode).toBe(200);
  expect((await change('posts', internalPostId, 'haha')).statusCode).toBe(404);
  const items = await batch({
    posts: [
      publicPostId,
      randomUUID(),
      hiddenPost.id,
      first.id,
      internalPostId,
    ].join(','),
    comments: [
      named.id,
      internalCommentId,
      anonymousId,
      hidden.id,
      randomUUID(),
    ].join(','),
  });
  expect(items).toEqual([
    {
      target: 'post',
      id: publicPostId,
      counts: { haha: 1 },
      total: 1,
      mine: 'haha',
    },
    { target: 'post', id: first.id, counts: {}, total: 0, mine: null },
    { target: 'comment', id: named.id, counts: {}, total: 0, mine: null },
    {
      target: 'comment',
      id: anonymousId,
      counts: { love: 1 },
      total: 1,
      mine: 'love',
    },
  ]);
  expect(JSON.stringify(items)).not.toContain(internalCommentId);
  expect(JSON.stringify(items)).not.toContain(internalPostId);
});

it('dọn cảm xúc khi xóa bài và xóa dây chuyền bình luận', async () => {
  const { id } = await post();
  const child = await comment(id);
  const sibling = await post();
  expect((await change('posts', id, 'like')).statusCode).toBe(200);
  expect((await change('comments', child.id, 'love')).statusCode).toBe(200);
  expect((await change('posts', sibling.id, 'haha')).statusCode).toBe(200);
  expect(await posts.remove(owner, id)).toBe(true);
  expect(
    await db.execute(
      sql`SELECT kind FROM reactions WHERE target_id IN (${id}, ${child.id})`,
    ),
  ).toEqual([]);
  expect(await batch({ posts: sibling.id })).toEqual([
    {
      target: 'post',
      id: sibling.id,
      counts: { haha: 1 },
      total: 1,
      mine: 'haha',
    },
  ]);
});

it('giữ đủ hai mươi cảm xúc được ghi đồng thời trên một bài', async () => {
  const { id } = await post();
  const users = Array.from({ length: 20 }, () => randomUUID());
  const responses = await Promise.all(
    users.map((user) => change('posts', id, 'like', user)),
  );
  for (const result of responses) {
    expect(result.statusCode).toBe(200);
    expect(reactionSummary.parse(result.json()).mine).toBe('like');
  }
  expect(await batch({ posts: id })).toEqual([
    { target: 'post', id, counts: { like: 20 }, total: 20, mine: null },
  ]);
});
