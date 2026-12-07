import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { confessionId, mediaPostPublished, postId } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it, vi } from 'vitest';
import { listPage } from '../../src/modules/posts/application/posts.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';

const owner = '01900000-0000-7000-8000-000000000011';
const admin = '01900000-0000-7000-8000-000000000012';
const nil = '00000000-0000-0000-0000-000000000000';

async function migrate(db: ServiceDatabase, file: string) {
  const fixture = new URL(`../../src/db/migrations/${file}`, import.meta.url);
  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(await readFile(fixture, 'utf8')));
  });
}

async function authorship(db: ServiceDatabase, id: string) {
  return db.execute(sql`
    SELECT content_type, user_id FROM anonymous_authorship WHERE content_id = ${id}
  `);
}

async function storedConfessionId(db: ServiceDatabase, id: string) {
  const [row] = await db.execute<{ public_id: string; author_id: string }>(sql`
    SELECT public_id, author_id FROM posts WHERE id = ${id} AND anonymous
  `);
  expect(row?.author_id).toBe(nil);
  expect(await authorship(db, id)).toEqual([
    { content_type: 'post', user_id: owner },
  ]);
  return confessionId.parse(row?.public_id);
}

async function verifyExpansion(db: ServiceDatabase) {
  await migrate(db, '0000_posts.sql');
  const [legacySecret, legacyNamed] = await db.execute<{ id: string }>(sql`
    INSERT INTO posts (author_id, body, anonymous, author_display_name)
    VALUES (${owner}, 'Bài ẩn danh cũ', true, NULL),
           (${owner}, 'Bài công khai cũ', false, 'Tên cũ')
    RETURNING id
  `);
  if (!legacySecret || !legacyNamed) throw new Error('Thiếu bài từ schema cũ.');
  await migrate(db, '0001_anonymous_authorship.sql');
  await storedConfessionId(db, legacySecret.id);
  expect(
    await db.execute(sql`
    SELECT author_id, author_display_name, public_id FROM posts WHERE id = ${legacyNamed.id}
  `),
  ).toEqual([
    { author_id: owner, author_display_name: 'Tên cũ', public_id: null },
  ]);
  expect(await authorship(db, legacyNamed.id)).toEqual([]);

  const [oldWrite] = await db.execute<{ mine: boolean; id: string }>(sql`
    INSERT INTO posts (author_id, body, anonymous, author_display_name)
    VALUES (${owner}, 'x', true, NULL)
    RETURNING author_id = ${owner} AS mine, id
  `);
  if (!oldWrite) throw new Error('Thiếu bài do image cũ ghi.');
  expect(oldWrite.mine).toBe(false);
  await storedConfessionId(db, oldWrite.id);
  const oldFeed = await db.execute(
    sql`SELECT author_id = ${owner} AS mine FROM posts`,
  );
  expect(oldFeed.map(({ mine }) => mine)).toEqual(
    expect.arrayContaining([true, false]),
  );
  expect(oldFeed.every(({ mine }) => typeof mine === 'boolean')).toBe(true);

  await expect(
    db.execute(sql`
    INSERT INTO posts (author_id, body, anonymous, author_display_name, public_id)
    VALUES (${owner}, 'x', false, 'Tên hiển thị', gen_random_uuid())
  `),
  ).rejects.toMatchObject({ cause: { constraint: 'posts_identity_split' } });
  await expect(
    db.execute(sql`
    INSERT INTO posts (author_id, body, anonymous, public_id)
    VALUES (${owner}, 'x', true, ${nil})
  `),
  ).rejects.toMatchObject({ cause: { constraint: 'posts_identity_split' } });

  await db.execute(sql`DELETE FROM posts WHERE id = ${oldWrite.id}`);
  expect(await authorship(db, oldWrite.id)).toEqual([]);
  await db.execute(sql`DELETE FROM posts`);
}

it('phân trang qua cùng timestamp, ẩn/hiện giao dịch và chỉ xoá theo chủ bài', async () => {
  await using cleanup = new AsyncDisposableStack();
  const postgres = await startPostgres();
  cleanup.defer(async () => {
    await postgres.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 2,
    maxWaiting: 4,
    timeoutMs: 1000,
    idleTimeoutMs: 10000,
  });
  cleanup.defer(() => db.close());
  await verifyExpansion(db);
  for (const file of [
    '0002_comments.sql',
    '0003_reactions.sql',
    '0004_user_erasure.sql',
    '0005_moderation_evidence.sql',
    '0006_notification_activity.sql',
    '0007_media.sql',
    '0008_act_as.sql',
  ]) {
    await migrate(db, file);
  }
  const posts = new PgPosts(db, () => 60);
  const secret = await posts.create(
    owner,
    { body: 'Riêng tư', anonymous: true },
    'Không được lưu',
  );
  expect(secret).toMatchObject({ author: null, mine: true });
  expect(postId.parse(secret.id)).toBe(secret.id);
  expect(secret.createdAt.endsWith(':00:00.000Z')).toBe(true);
  const secretPublicId = await storedConfessionId(db, secret.id);
  expect(
    await db.execute(sql`
    SELECT count(*)::integer AS count FROM posts WHERE anonymous AND author_id <> ${nil}
  `),
  ).toEqual([{ count: 0 }]);
  const named = await posts.create(
    owner,
    { body: 'Công khai', anonymous: false },
    'Tên hiển thị',
  );
  expect(named.author).toEqual({ id: owner, displayName: 'Tên hiển thị' });
  const exact = '2026-12-03T09:47:31.123Z';
  await db.execute(sql`UPDATE posts SET created_at = ${exact}::timestamptz`);
  const listed = await posts.list(owner, undefined, 10, 'visible');
  expect(listed.find(({ post }) => post.id === secret.id)).toMatchObject({
    post: { createdAt: '2026-12-03T09:00:00.000Z', author: null, mine: true },
    position: { id: secret.id, createdAt: exact },
  });
  expect(listed.find(({ post }) => post.id === named.id)?.post.createdAt).toBe(
    exact,
  );
  const quarterHour = await new PgPosts(db, () => 15).list(
    admin,
    undefined,
    10,
    'visible',
  );
  expect(
    quarterHour.find(({ post }) => post.id === secret.id)?.post,
  ).toMatchObject({
    createdAt: '2026-12-03T09:45:00.000Z',
    author: null,
    mine: false,
  });
  const first = await listPage(posts, admin, undefined, 1, 'visible');
  expect(first.items).toHaveLength(1);
  expect(first.next).toEqual({ id: first.items[0]?.id, createdAt: exact });
  const second = await listPage(posts, admin, first.next, 1, 'visible');
  expect(second.next).toBeUndefined();
  expect([...first.items, ...second.items].map(({ id }) => id).sort()).toEqual(
    [secret.id, named.id].sort(),
  );
  expect(await posts.moderate(admin, secret.id, true)).toBe(true);
  expect(await posts.moderate(owner, secret.id, true)).toBe(true);
  expect(
    await db.execute(sql`SELECT hidden_by FROM posts WHERE id = ${secret.id}`),
  ).toEqual([{ hidden_by: admin }]);
  expect(
    (await posts.list(admin, undefined, 10, 'hidden'))[0]?.post,
  ).toMatchObject({
    author: null,
    mine: false,
    status: 'hidden',
  });
  expect(await posts.counts()).toMatchObject({ posts: 2, hiddenPosts: 1 });
  expect(await posts.list(admin, undefined, 10, 'visible')).toHaveLength(1);
  expect(await posts.moderate(admin, secret.id, false)).toBe(true);
  expect(await posts.list(owner, undefined, 10, 'visible')).toHaveLength(2);
  expect(await posts.moderate(admin, secretPublicId, true)).toBe(true);
  expect((await posts.list(admin, undefined, 10, 'hidden'))[0]?.post.id).toBe(
    secret.id,
  );
  expect(await posts.moderate(admin, secretPublicId, false)).toBe(true);
  expect(await posts.list(owner, undefined, 10, 'visible')).toHaveLength(2);
  expect(await posts.remove(admin, secret.id)).toBe(false);
  expect(await posts.remove(admin, secretPublicId)).toBe(false);
  expect(await posts.remove(owner, secret.id)).toBe(true);
  expect(await authorship(db, secret.id)).toEqual([]);
  const another = await posts.create(
    owner,
    { body: 'Bài thứ hai', anonymous: true },
    null,
  );
  expect(
    await posts.remove(owner, await storedConfessionId(db, another.id)),
  ).toBe(true);
  expect(await authorship(db, another.id)).toEqual([]);
  expect(await posts.remove(admin, named.id)).toBe(false);
  expect(await posts.remove(owner, named.id)).toBe(true);
  const accountId = randomUUID();
  const otherAccount = randomUUID();
  const page = await posts.create(
    owner,
    { body: 'Bài của trang', anonymous: false },
    'Trang CLB',
    accountId,
  );
  expect(page).toMatchObject({
    author: { id: accountId, displayName: 'Trang CLB' },
    mine: false,
  });
  expect(
    await db.execute(sql`
    SELECT author_account_id, actor_user_id FROM posts WHERE id = ${page.id}
  `),
  ).toEqual([{ author_account_id: accountId, actor_user_id: owner }]);
  expect(await posts.remove(owner, page.id)).toBe(false);
  expect(
    await posts.edit(owner, page.id, 'Sai trang', {
      accountId: otherAccount,
      ownOnly: false,
    }),
  ).toBe(false);
  expect(
    await posts.remove(owner, page.id, {
      accountId: otherAccount,
      ownOnly: false,
    }),
  ).toBe(false);
  expect(
    await posts.edit(admin, page.id, 'Không phải tác giả', {
      accountId,
      ownOnly: true,
    }),
  ).toBe(false);
  expect(await posts.remove(admin, page.id, { accountId, ownOnly: true })).toBe(
    false,
  );
  expect(
    await posts.edit(owner, page.id, 'Editor sửa bài mình', {
      accountId,
      ownOnly: true,
    }),
  ).toBe(true);
  expect(
    await posts.edit(admin, page.id, 'Admin sửa bài trang', {
      accountId,
      ownOnly: false,
    }),
  ).toBe(true);
  expect(
    await db.execute(sql`
    SELECT revision, body FROM posts WHERE id = ${page.id}
  `),
  ).toEqual([{ revision: 3, body: 'Admin sửa bài trang' }]);
  const secondPagePost = await posts.create(
    owner,
    { body: 'Bài thứ hai', anonymous: false },
    'Trang CLB',
    accountId,
  );
  expect(await posts.remove(owner, page.id, { accountId, ownOnly: true })).toBe(
    true,
  );
  expect(
    await posts.remove(admin, secondPagePost.id, { accountId, ownOnly: false }),
  ).toBe(true);
}, 180_000);

it('gắn ảnh vào bài ẩn danh và phát trạng thái ảnh theo phiên bản', async () => {
  const postgres = await startPostgres();
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 2,
    maxWaiting: 4,
    timeoutMs: 1000,
    idleTimeoutMs: 1000,
  });
  try {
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
    ])
      await migrate(db, file);
    const reserve = vi.fn(async () => false);
    const media = { reserve, hold: async () => true, evidence: async () => [] };
    const posts = new PgPosts(db, () => 60, media);
    const id = randomUUID();
    const draft = { body: 'Ảnh đính kèm', anonymous: true, mediaIds: [id] };
    await expect(posts.create(owner, draft, null)).rejects.toThrow();
    expect(await posts.list(owner, undefined, 10)).toEqual([]);
    reserve.mockResolvedValue(true);
    const post = await posts.create(owner, draft, null);
    const canonical = await storedConfessionId(db, post.id);
    expect(reserve).toHaveBeenLastCalledWith(owner, canonical, [id]);
    expect((await posts.list(admin, undefined, 10))[0]?.post).toMatchObject({
      author: null,
      mediaIds: [id],
    });
    expect(await posts.moderate(admin, post.id, true)).toBe(true);
    const records =
      await db.execute(sql`SELECT envelope->'payload' AS payload FROM outbox
      WHERE subject = ${mediaPostPublished} ORDER BY id`);
    expect(records).toEqual([
      {
        payload: {
          targetId: canonical,
          scope: 'public',
          expiresAt: null,
          revision: 2,
        },
      },
      {
        payload: {
          targetId: canonical,
          scope: 'hidden',
          expiresAt: null,
          revision: 3,
        },
      },
    ]);
  } finally {
    await db.close();
    await postgres.stop();
  }
});
