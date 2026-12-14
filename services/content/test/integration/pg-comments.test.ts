import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { commentPage, confessionId, postId } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { registerCommentRoutes } from '../../src/modules/comments/http/routes.js';
import { PgComments } from '../../src/modules/comments/infrastructure/pg-comments.js';
import { createCursorCodec } from '../../src/modules/posts/http/cursor.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';

const owner = randomUUID();
const b = randomUUID();
const c = randomUUID();
const admin = randomUUID();
const cursors = createCursorCodec(Buffer.alloc(32, 1));
const exact = '2026-12-03T09:47:31.123Z';
const headers = { 'x-service-token': 'gateway', authorization: 'Bearer ' + b };
let db: ServiceDatabase;
let comments: PgComments;
let posts: PgPosts;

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
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

const post = (anonymous = true) =>
  posts.create(
    owner,
    { body: 'Bài viết', anonymous },
    anonymous ? null : 'Chủ bài',
  );
const topPath = (id: string) =>
  '/internal/v1/content/posts/' + id + '/comments';
const replyPath = (id: string) =>
  '/internal/v1/content/comments/' + id + '/replies';
async function add(
  actor: string,
  id: string,
  parentId?: string,
  anonymous = true,
) {
  const created = await comments.create(actor, id, {
    body: 'Bình luận',
    anonymous,
    displayName: 'Tên hiển thị',
    ...(parentId !== undefined && { parentId }),
  });
  if (typeof created === 'string') throw new Error(created);
  return created;
}

async function stored(id: string) {
  const [row] = await db.execute<{
    id: string;
    public_id: string | null;
    parent_id: string | null;
    reply_to_id: string | null;
    author_id: string | null;
    author_display_name: string | null;
    status: string;
    body: string;
    hidden_by: string | null;
    hidden_at: string | null;
  }>(sql`SELECT * FROM comments WHERE COALESCE(public_id, id) = ${id}`);
  if (!row) throw new Error('Thiếu bình luận trong cơ sở dữ liệu.');
  return row;
}

async function list(
  id: string,
  thread: 'comments' | 'replies' = 'comments',
  actor = b,
) {
  return (await comments.list(actor, thread, id, undefined, 100))?.rows.map(
    ({ comment }) => comment,
  );
}

it('chỉ cho ẩn danh trên confession và luôn che danh tính chủ confession', async () => {
  const namedPost = await post(false);
  const draft = { body: 'Nội dung', anonymous: true };
  expect(await comments.create(b, namedPost.id, draft)).toBe('invalid_request');
  expect(
    await comments.create(b, namedPost.id, { ...draft, anonymous: false }),
  ).toBe('invalid_request');
  const named = await add(b, namedPost.id, undefined, false);
  expect(postId.parse(named.id)).toBe(named.id);
  expect(named).toMatchObject({
    anonymous: false,
    author: { id: b, displayName: 'Tên hiển thị' },
  });
  const confession = await post();
  const author = await add(owner, confession.id, undefined, false);
  expect(author).toMatchObject({
    anonymous: true,
    author: null,
    anonymousLabel: { kind: 'post_author' },
    mine: true,
  });
  expect(await stored(author.id)).toMatchObject({
    author_id: null,
    author_display_name: null,
  });
  expect((await add(owner, confession.id)).anonymousLabel).toEqual({
    kind: 'post_author',
  });
  expect((await add(b, confession.id, undefined, false)).author?.id).toBe(b);
  expect(
    (await list(confession.id))?.find(({ id }) => id === author.id)?.mine,
  ).toBe(false);
});

it('giữ bí danh theo confession sau khi xoá và cấp liên tục khi tạo đồng thời', async () => {
  const confession = await post();
  const other = await post();
  const first = await add(b, confession.id);
  const second = await add(c, confession.id);
  expect(first.anonymousLabel).toEqual({ kind: 'alias', number: 1 });
  expect(second.anonymousLabel).toEqual({ kind: 'alias', number: 2 });
  expect((await add(b, confession.id)).anonymousLabel).toEqual(
    first.anonymousLabel,
  );
  expect(await comments.remove(b, first.id)).toBe(true);
  expect((await add(b, confession.id)).anonymousLabel).toEqual(
    first.anonymousLabel,
  );
  expect((await add(b, other.id)).anonymousLabel).toEqual({
    kind: 'alias',
    number: 1,
  });

  const concurrent = await post();
  const created = await Promise.all(
    Array.from({ length: 30 }, () => add(randomUUID(), concurrent.id)),
  );
  const labels = created.map(({ anonymousLabel }) =>
    anonymousLabel?.kind === 'alias' ? anonymousLabel.number : 0,
  );
  expect(labels.sort((a, b) => a - b)).toEqual(
    Array.from({ length: 30 }, (_, i) => i + 1),
  );
});

it('ràng buộc dữ liệu bình luận ngay ở PostgreSQL', async () => {
  const { id } = await post();
  const anonymous = (await stored((await add(b, id)).id)).id;
  const named = (await add(b, id, undefined, false)).id;
  for (const update of [
    sql`UPDATE comments SET public_id = uuidv7() WHERE id = ${anonymous}`,
    sql`UPDATE comments SET author_id = ${b} WHERE id = ${anonymous}`,
    sql`UPDATE comments SET alias_number = NULL WHERE id = ${anonymous}`,
    sql`UPDATE comments SET anonymous_label = 'post_author' WHERE id = ${anonymous}`,
    sql`UPDATE comments SET author_display_name = NULL WHERE id = ${named}`,
    sql`UPDATE comments SET status = 'hidden' WHERE id = ${named}`,
    sql`UPDATE comments SET status = 'removed' WHERE id = ${named}`,
    sql`UPDATE comments SET body = '' WHERE id = ${named}`,
    sql`UPDATE comments SET parent_id = id WHERE id = ${named}`,
  ]) {
    await expect(db.execute(update)).rejects.toMatchObject({
      cause: { code: '23514' },
    });
  }
});

it('làm phẳng trả lời, chiếu ID công khai và làm tròn thời gian ẩn danh', async () => {
  const confession = await post();
  const root = await add(owner, confession.id);
  const reply = await add(b, confession.id, root.id);
  const flattened = await add(c, confession.id, reply.id);
  const rootRow = await stored(root.id);
  const replyRow = await stored(reply.id);
  const flattenedRow = await stored(flattened.id);
  expect(flattenedRow).toMatchObject({
    parent_id: rootRow.id,
    reply_to_id: replyRow.id,
    public_id: flattened.id,
  });
  expect(flattened).toMatchObject({
    postId: confession.id,
    parentId: root.id,
    replyToId: reply.id,
    replyCount: 0,
  });
  expect(confessionId.parse(flattened.id)).not.toBe(flattenedRow.id);
  expect(reply).toMatchObject({ parentId: root.id, replyToId: null });
  const named = await add(c, confession.id, root.id, false);
  await db.execute(
    sql`UPDATE comments SET created_at = ${exact}::timestamptz WHERE post_id = (SELECT id FROM posts WHERE public_id = ${confession.id})`,
  );
  const replies = await list(root.id, 'replies');
  expect(replies?.find(({ id }) => id === flattened.id)).toMatchObject({
    parentId: root.id,
    replyToId: reply.id,
    createdAt: '2026-12-03T09:00:00.000Z',
  });
  expect(replies?.find(({ id }) => id === named.id)?.createdAt).toBe(exact);
  const quarter = await new PgComments(db, () => 15).list(
    b,
    'replies',
    root.id,
    undefined,
    10,
  );
  expect(
    quarter?.rows.find(({ comment }) => comment.id === flattened.id),
  ).toMatchObject({
    comment: { createdAt: '2026-12-03T09:45:00.000Z' },
    position: { id: flattenedRow.id, createdAt: exact },
  });
  expect(await list(rootRow.id, 'replies')).toBeUndefined();
});

it('phân trang cấp 1 và cấp 2 theo ID khi trùng giờ, chặn cursor chéo luồng', async () => {
  const confession = await post();
  const other = await post();
  const top = await Promise.all(
    Array.from({ length: 5 }, () => add(b, confession.id)),
  );
  const root = top[0]!;
  const replies = await Promise.all(
    Array.from({ length: 5 }, () => add(c, confession.id, root.id)),
  );
  const idsInOrder = async (items: typeof top) => {
    const pairs = await Promise.all(
      items.map(async ({ id }) => ({ id, internal: (await stored(id)).id })),
    );
    return pairs
      .sort((a, b) => a.internal.localeCompare(b.internal))
      .map(({ id }) => id);
  };
  await db.execute(
    sql`UPDATE comments SET created_at = ${exact}::timestamptz WHERE post_id = (SELECT id FROM posts WHERE public_id = ${confession.id})`,
  );
  const [postRow] = await db.execute<{ public_id: string }>(
    sql`SELECT public_id FROM posts WHERE public_id = ${confession.id}`,
  );
  const app = await createServiceApp(
    {
      routes(server) {
        registerCommentRoutes(server, {
          store: comments,
          cursors,
          verifyService: async () => 'gateway',
          verifyAccess: async () => ({ userId: b }),
          limits: () => ({ maxBody: 2000, pageSize: 2, maxPageSize: 3 }),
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

  async function pages(url: string, otherUrl: string) {
    const collected = [];
    let cursor: string | null = null;
    for (const size of [2, 2, 1]) {
      const response = await app.server.inject({
        url: url + '?limit=2' + (cursor ? '&cursor=' + cursor : ''),
        headers,
      });
      expect(response.statusCode).toBe(200);
      const page = commentPage.parse(response.json());
      expect(page.items).toHaveLength(size);
      collected.push(...page.items.map(({ id }) => id));
      cursor = page.nextCursor;
      if (size === 2) expect(cursor).toBeTruthy();
      if (cursor) {
        const crossed = await app.server.inject({
          url: otherUrl + '?cursor=' + cursor,
          headers,
        });
        expect(crossed.statusCode).toBe(400);
        expect(crossed.json()).toMatchObject({ code: 'p1.invalid_request' });
        expect(response.body).not.toContain(exact);
      }
    }
    expect(cursor).toBeNull();
    return collected;
  }

  try {
    expect(await pages(topPath(confession.id), topPath(other.id))).toEqual(
      await idsInOrder(top),
    );
    expect(await pages(topPath(postRow!.public_id), topPath(other.id))).toEqual(
      await idsInOrder(top),
    );
    expect(await pages(replyPath(root.id), replyPath(top[1]!.id))).toEqual(
      await idsInOrder(replies),
    );
  } finally {
    await app.close();
  }
});

it('lọc bình luận ẩn, chỉ giữ hàng đã xoá còn trả lời hiển thị', async () => {
  const { id } = await post();
  const root = await add(b, id);
  const hidden = await add(b, id);
  const removed = await add(b, id);
  const shownReply = await add(c, id, root.id);
  const hiddenReply = await add(c, id, root.id);
  const removedReply = await add(c, id, root.id);
  expect(await comments.moderate(admin, hidden.id, true)).toBe(true);
  expect(await comments.moderate(admin, hiddenReply.id, true)).toBe(true);
  expect(await comments.remove(c, removedReply.id)).toBe(true);
  expect(await comments.remove(b, removed.id)).toBe(true);
  expect(await list(id)).toEqual([{ ...root, replyCount: 1 }]);
  expect(await comments.remove(b, root.id)).toBe(true);
  expect(await list(id)).toEqual([
    {
      ...root,
      body: '',
      author: null,
      anonymousLabel: null,
      mine: false,
      removed: true,
      replyCount: 1,
    },
  ]);
  expect(await list(root.id, 'replies')).toEqual([
    { ...shownReply, mine: false },
  ]);
  expect(await comments.remove(c, shownReply.id)).toBe(true);
  expect(await list(id)).toEqual([]);
  expect(await list(root.id, 'replies')).toEqual([]);
  expect(await list(hidden.id, 'replies')).toBeUndefined();
  expect(await list(hiddenReply.id, 'replies')).toBeUndefined();
});

it('từ chối tạo và liệt kê khi bài hoặc bình luận cha không hợp lệ', async () => {
  const { id } = await post();
  const root = await add(b, id);
  const reply = await add(c, id, root.id);
  const other = await post();
  const draft = { body: 'Nội dung', anonymous: true };
  expect(
    await comments.create(b, other.id, { ...draft, parentId: root.id }),
  ).toBe('not_found');
  expect(
    await comments.create(b, id, {
      ...draft,
      parentId: (await stored(root.id)).id,
    }),
  ).toBe('not_found');
  expect(await list(reply.id, 'replies')).toBeUndefined();
  expect(await comments.moderate(admin, root.id, true)).toBe(true);
  expect(await comments.create(b, id, { ...draft, parentId: root.id })).toBe(
    'not_found',
  );
  expect(await comments.moderate(admin, root.id, false)).toBe(true);
  expect(await posts.moderate(admin, id, true)).toBe(true);
  expect(await comments.create(b, id, draft)).toBe('not_found');
  expect(await list(id)).toBeUndefined();
  expect(await list(root.id, 'replies')).toBeUndefined();
  expect(await posts.remove(owner, id)).toBe(true);
  expect(await comments.create(b, id, draft)).toBe('not_found');
  expect(await list(id)).toBeUndefined();
});

it('chỉ chủ bình luận xoá được và kiểm duyệt theo đúng phiên bản UUID', async () => {
  const { id } = await post();
  const secret = await add(b, id);
  const named = await add(b, id, undefined, false);
  const internal = (await stored(secret.id)).id;
  expect(await comments.remove(b, internal)).toBe(false);
  expect(await comments.moderate(admin, internal, true)).toBe(false);
  expect(await comments.remove(c, secret.id)).toBe(false);
  expect(
    await db.execute(
      sql`SELECT user_id FROM anonymous_authorship WHERE content_type = 'comment' AND content_id = ${internal}`,
    ),
  ).toEqual([{ user_id: b }]);
  for (const item of [secret, named]) {
    expect(await comments.moderate(admin, item.id, true)).toBe(true);
    const hidden = await stored(item.id);
    expect(hidden).toMatchObject({
      status: 'hidden',
      hidden_by: admin,
      hidden_at: expect.any(String),
    });
    expect(await comments.moderate(c, item.id, true)).toBe(true);
    expect(await stored(item.id)).toEqual(hidden);
    expect(await comments.moderate(admin, item.id, false)).toBe(true);
    expect(await comments.moderate(admin, item.id, false)).toBe(true);
    expect(await stored(item.id)).toMatchObject({
      status: 'visible',
      hidden_by: null,
      hidden_at: null,
    });
    expect(await comments.moderate(admin, item.id, true)).toBe(true);
    expect(await comments.remove(b, item.id)).toBe(true);
    expect(await stored(item.id)).toMatchObject({
      status: 'removed',
      body: '',
      author_display_name: null,
      hidden_by: null,
      hidden_at: null,
    });
    expect(await comments.remove(b, item.id)).toBe(false);
    expect(await comments.moderate(admin, item.id, true)).toBe(false);
    expect(await comments.moderate(admin, item.id, false)).toBe(false);
  }
  expect(
    await db.execute(
      sql`SELECT 1 FROM anonymous_authorship WHERE content_type = 'comment' AND content_id = ${internal}`,
    ),
  ).toEqual([]);
  expect((await stored(named.id)).author_id).toBe(b);
});

it('xoá bài dọn bình luận, bí danh và liên kết tác giả', async () => {
  const { id } = await post();
  const root = await add(b, id);
  const reply = await add(c, id, root.id);
  const rootId = (await stored(root.id)).id;
  const replyId = (await stored(reply.id)).id;
  expect(await posts.remove(owner, id)).toBe(true);
  expect(
    await db.execute(
      sql`SELECT c.id FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.public_id = ${id} ORDER BY c.id`,
    ),
  ).toEqual([rootId, replyId].sort().map((id) => ({ id })));
  expect(
    await db.execute(
      sql`SELECT 1 FROM confession_aliases a JOIN posts p ON p.id = a.post_id WHERE p.public_id = ${id}`,
    ),
  ).toEqual([]);
  expect(
    await db.execute(
      sql`SELECT 1 FROM anonymous_authorship WHERE content_id IN (${rootId}, ${replyId}, (SELECT id FROM posts WHERE public_id = ${id}))`,
    ),
  ).toEqual([]);
});
