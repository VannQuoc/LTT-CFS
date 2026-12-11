import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { eraseUser } from '../../src/modules/erasure/infrastructure/pg-erasure.js';
import { PgEvidence } from '../../src/modules/moderation/infrastructure/pg-evidence.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';
import { PgComments } from '../../src/modules/comments/infrastructure/pg-comments.js';

let db: ServiceDatabase;
let evidence: PgEvidence;
let posts: PgPosts;
const reporterId = randomUUID();
const owner = randomUUID();
const limits = {
  batch: 100,
  expiryHours: 1,
  withdrawnDays: 30,
  removedDays: 180,
};

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(async () => {
      await postgres.stop();
    });
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 4,
      maxWaiting: 8,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    const migrations = new URL('../../src/db/migrations/', import.meta.url);
    for (const name of (await readdir(migrations)).sort())
      await db.execute(
        sql.raw(await readFile(new URL(name, migrations), 'utf8')),
      );
    evidence = new PgEvidence(db);
    posts = new PgPosts(db, () => 60);
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

function close(
  targetId: string,
  caseId: string,
  outcome: 'violation' | 'no_violation',
  closedAt = new Date().toISOString(),
) {
  return {
    event_id: randomUUID(),
    payload: { targetId, caseId, targetType: 'post', outcome, closedAt },
  };
}

it('ghim đúng phiên bản, giữ qua hết hạn và xoá bài, không chứa liên kết tác giả ẩn danh', async () => {
  const post = await posts.create(
    owner,
    { body: 'Bản báo cáo', anonymous: true },
    null,
  );
  const caseId = randomUUID();
  const target = { targetType: 'post', targetId: post.id } as const;
  await db.execute(
    sql`UPDATE posts SET body = 'Bản chỉnh sửa' WHERE coalesce(public_id, id) = ${post.id}`,
  );
  expect(await evidence.version(target)).toMatchObject({
    version: 2,
    visible: true,
    scope: { tier: 'platform' },
  });
  expect(
    await evidence.hold({ ...target, caseId, reporterId, version: 1 }),
  ).toEqual({
    available: true,
    scope: { tier: 'platform' },
    reach: 0,
  });
  await db.execute(
    sql`UPDATE posts SET expires_at = now() - interval '2 hours' WHERE coalesce(public_id, id) = ${post.id}`,
  );
  expect(await posts.list(reporterId, undefined, 10, 'visible')).toHaveLength(
    0,
  );
  await evidence.purge(limits);
  expect(await evidence.read(caseId)).toEqual({
    evidence: {
      body: 'Bản báo cáo',
      state: 'expired',
      anonymous: true,
      version: 1,
    },
  });
  expect(await evidence.sanctionSubject(caseId)).toEqual({ userId: null });
  expect(await posts.remove(owner, post.id)).toBe(true);
  await evidence.purge(limits);
  expect(await evidence.read(caseId)).toEqual({
    evidence: {
      body: 'Bản báo cáo',
      state: 'removed',
      anonymous: true,
      version: 1,
    },
  });
  expect(
    JSON.stringify(
      await db.execute(
        sql`SELECT * FROM content_holds WHERE case_id = ${caseId}`,
      ),
    ),
  ).not.toContain(owner);
  const closed = close(post.id, caseId, 'no_violation');
  await evidence.release(closed, 180);
  await evidence.release(closed, 180);
  expect(await evidence.read(caseId)).toEqual({ evidence: null });
  await evidence.purge(limits);
  expect(await evidence.version(target)).toBeNull();
});

it('xoá định danh trước, giữ bằng chứng vi phạm tới hạn, rồi xoá bài đã xoá tài khoản', async () => {
  const authorId = randomUUID();
  const post = await posts.create(
    authorId,
    { body: 'Bài công khai', anonymous: false },
    'Tác giả',
  );
  const caseId = randomUUID();
  const target = { targetType: 'post', targetId: post.id } as const;
  await evidence.hold({ ...target, caseId, reporterId, version: 1 });
  await eraseUser(db, authorId, randomUUID());
  expect(await evidence.read(caseId)).toEqual({
    evidence: {
      body: 'Bài công khai',
      state: 'removed',
      anonymous: false,
      version: 1,
    },
  });
  expect(await evidence.sanctionSubject(caseId)).toEqual({ userId: null });
  expect(await evidence.owns(caseId, authorId)).toEqual({ owns: false });
  await evidence.release(close(post.id, caseId, 'violation'), 180);
  await evidence.purge(limits);
  expect((await evidence.read(caseId)).evidence).not.toBeNull();
  await db.execute(
    sql`UPDATE content_holds SET purge_at = now() - interval '1 day' WHERE case_id = ${caseId}`,
  );
  await evidence.purge(limits);
  expect(await evidence.read(caseId)).toEqual({ evidence: null });
  expect(await evidence.version(target)).toBeNull();
});

it('thay đổi hiển thị theo đúng hồ sơ và không mở bài có phạm vi vào feed P1', async () => {
  const post = await posts.create(
    owner,
    { body: 'Bài nhóm', anonymous: true },
    null,
  );
  const groupId = randomUUID();
  await db.execute(
    sql`UPDATE posts SET scope_type = 'group', scope_id = ${groupId}, school_id = ${randomUUID()},
      audience_key = ${'group:' + groupId + ':members'} WHERE coalesce(public_id, id) = ${post.id}`,
  );
  expect(
    (await posts.list(reporterId, undefined, 100, 'visible')).map(
      ({ post }) => post.id,
    ),
  ).not.toContain(post.id);
  const target = {
    targetType: 'post',
    targetId: post.id,
    version: 1,
    reporterId,
  } as const;
  const first = randomUUID();
  const second = randomUUID();
  expect(await evidence.hold({ ...target, caseId: first })).toMatchObject({
    scope: { tier: 'group', scopeId: groupId },
  });
  await evidence.hold({ ...target, caseId: second });
  const remove = {
    caseId: first,
    mode: 'remove',
    operationId: randomUUID(),
  } as const;
  expect(await evidence.visibility(remove)).toEqual({ applied: true });
  expect(
    await evidence.visibility({
      caseId: second,
      mode: 'restore',
      operationId: randomUUID(),
    }),
  ).toEqual({ applied: false });
  expect(
    await evidence.visibility({
      caseId: second,
      mode: 'hide',
      operationId: randomUUID(),
    }),
  ).toEqual({ applied: false });
  expect((await evidence.read(first)).evidence).toMatchObject({
    state: 'removed',
  });
  expect(
    await evidence.visibility({
      caseId: first,
      mode: 'restore',
      operationId: randomUUID(),
    }),
  ).toEqual({ applied: true });
  expect((await evidence.read(first)).evidence).toMatchObject({
    state: 'visible',
  });
  expect(await evidence.visibility(remove)).toEqual({ applied: true });
  expect((await evidence.read(first)).evidence).toMatchObject({
    state: 'visible',
  });
});

it('giữ bình luận ẩn danh qua xoá bình luận lẫn bài cha', async () => {
  const post = await posts.create(
    owner,
    { body: 'Bài cha', anonymous: true },
    null,
  );
  const comments = new PgComments(db, () => 60);
  const comment = await comments.create(reporterId, post.id, {
    body: 'Bình luận',
    displayName: 'Người viết',
    anonymous: true,
  });
  expect(typeof comment).toBe('object');
  if (typeof comment !== 'object') throw new Error('Thiếu bình luận');
  const caseId = randomUUID();
  await evidence.hold({
    targetType: 'comment',
    targetId: comment.id,
    caseId,
    reporterId: owner,
    version: 1,
  });
  expect(await comments.remove(reporterId, comment.id)).toBe(true);
  expect(await posts.remove(owner, post.id)).toBe(true);
  expect(await evidence.read(caseId)).toEqual({
    evidence: {
      body: 'Bình luận',
      state: 'removed',
      anonymous: true,
      version: 1,
    },
  });
});
