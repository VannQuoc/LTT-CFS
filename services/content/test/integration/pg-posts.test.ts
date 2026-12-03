import { readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it } from 'vitest';
import { listPage } from '../../src/modules/posts/application/posts.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';

const owner = '01900000-0000-7000-8000-000000000011';
const admin = '01900000-0000-7000-8000-000000000012';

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
  const fixture = new URL(
    '../../src/db/migrations/0000_posts.sql',
    import.meta.url,
  );
  await db.execute(sql.raw(await readFile(fixture, 'utf8')));
  const posts = new PgPosts(db);
  const secret = await posts.create(
    owner,
    { body: 'Riêng tư', anonymous: true },
    'Không được lưu',
  );
  expect(secret).toMatchObject({ author: null, mine: true });
  const named = await posts.create(
    owner,
    { body: 'Công khai', anonymous: false },
    'Tên hiển thị',
  );
  expect(named.author).toEqual({ id: owner, displayName: 'Tên hiển thị' });
  await db.execute(
    sql`UPDATE posts SET created_at = statement_timestamp()::timestamptz(3)`,
  );
  const first = await listPage(posts, admin, undefined, 1, 'visible');
  expect(first.items).toHaveLength(1);
  expect(first.next).toBeDefined();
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
  expect((await posts.list(admin, undefined, 10, 'hidden'))[0]).toMatchObject({
    author: null,
    mine: false,
    status: 'hidden',
  });
  expect(await posts.counts()).toMatchObject({ posts: 2, hiddenPosts: 1 });
  expect(await posts.list(admin, undefined, 10, 'visible')).toHaveLength(1);
  expect(await posts.moderate(admin, secret.id, false)).toBe(true);
  expect(await posts.list(owner, undefined, 10, 'visible')).toHaveLength(2);
  expect(await posts.remove(admin, secret.id)).toBe(false);
  expect(await posts.remove(owner, secret.id)).toBe(true);
}, 180_000);
