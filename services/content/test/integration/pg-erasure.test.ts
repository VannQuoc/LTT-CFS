import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import {
  commentItem,
  contentActivitySubjects,
  erasureCompletionSubjects,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { decodeOutboxEvent } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { exportProjection } from '../../src/export-projection.js';
import { PgComments } from '../../src/modules/comments/infrastructure/pg-comments.js';
import { receiveErasure } from '../../src/modules/erasure/infrastructure/nats-erasure.js';
import { eraseUser } from '../../src/modules/erasure/infrastructure/pg-erasure.js';

it('phần xuất Content chứa bài ẩn danh của chính chủ với ID công khai', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  const [mine] = await db.execute<{ id: string; public_id: string }>(sql`
    INSERT INTO posts (author_id, body, anonymous)
    VALUES (${owner}, 'Bài của chủ bản xuất', true)
    RETURNING id, public_id
  `);
  if (!mine) throw new Error('Thiếu bài kiểm thử.');
  await db.execute(sql`
    INSERT INTO posts (author_id, body, anonymous)
    VALUES (${other}, 'Bài của người khác', true)
  `);
  const projection = exportProjection(owner);
  const posts = await db.execute(projection.posts);
  expect(posts).toEqual([
    expect.objectContaining({
      id: mine.public_id,
      body: 'Bài của chủ bản xuất',
      anonymous: true,
    }),
  ]);
  const exported = JSON.stringify(posts);
  for (const privateId of [mine.id, owner, other])
    expect(exported).not.toContain(privateId);
  expect(await db.execute(projection.comments)).toEqual([]);
  expect(await db.execute(projection.reactions)).toEqual([]);
});

let db: ServiceDatabase;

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
    for (const name of (await readdir(migrations)).sort()) {
      await db.execute(
        sql.raw(await readFile(new URL(name, migrations), 'utf8')),
      );
    }
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

it('xoá bài công khai, giữ confession, ẩn danh bình luận và báo hoàn tất mỗi sự kiện mới', async () => {
  const user = randomUUID();
  const other = randomUUID();
  const nil = '00000000-0000-0000-0000-000000000000';
  const event = {
    event_id: randomUUID(),
    entity_id: user,
    version: 1,
    payload: { userId: user },
  };
  const consume = (input: typeof event) =>
    receiveErasure((id, eventId) => eraseUser(db, id, eventId), input);
  async function post(author: string, anonymous = false) {
    const [row] = await db.execute<{
      id: string;
      public_id: string | null;
    }>(sql`
      INSERT INTO posts (author_id, author_display_name, body, anonymous)
      VALUES (${author}, ${anonymous ? null : 'Tên gốc'}, 'Nội dung', ${anonymous})
      RETURNING id, public_id
    `);
    if (!row) throw new Error('Thiếu bài viết kiểm thử.');
    return row;
  }
  const own = await post(user);
  const remaining = await post(other);
  const anonymous = await post(user, true);
  const otherConfession = await post(other, true);
  const comments = new PgComments(db, () => 60);
  const doomed = await comments.create(other, own.id, {
    anonymous: false,
    body: 'Bình luận khác',
    displayName: 'Bạn khác',
  });
  const publicComment = await comments.create(user, remaining.id, {
    anonymous: false,
    body: 'Bình luận công khai',
    displayName: 'Tên gốc',
  });
  const secret = await comments.create(user, otherConfession.public_id!, {
    anonymous: true,
    body: 'Bình luận ẩn danh',
  });
  if (
    typeof doomed !== 'object' ||
    typeof publicComment !== 'object' ||
    typeof secret !== 'object'
  )
    throw new Error('Thiếu bình luận kiểm thử.');
  await db.execute(sql`
    INSERT INTO reactions (target_type, target_id, user_id, kind) VALUES
      ('post', ${own.id}, ${other}, 'like'),
      ('comment', ${doomed.id}, ${other}, 'like'),
      ('post', ${remaining.id}, ${user}, 'like'),
      ('post', ${remaining.id}, ${other}, 'like')
  `);
  const hidden = await post(other);
  await db.execute(
    sql`UPDATE posts SET status = 'hidden', hidden_at = now(), hidden_by = ${user} WHERE id = ${hidden.id}`,
  );

  await consume(event);
  await consume(event);
  const preserved = await comments.list(
    nil,
    'comments',
    remaining.id,
    undefined,
    10,
  );
  expect(commentItem.parse(preserved?.rows[0]?.comment)).toMatchObject({
    id: publicComment.id,
    author: { id: nil, displayName: 'Người dùng đã xoá' },
    mine: false,
  });
  expect(await comments.remove(nil, publicComment.id)).toBe(false);
  expect(await comments.remove(user, publicComment.id)).toBe(false);
  const secrets = await comments.list(
    user,
    'comments',
    otherConfession.public_id!,
    undefined,
    10,
  );
  expect(commentItem.parse(secrets?.rows[0]?.comment)).toMatchObject({
    id: secret.id,
    author: null,
    mine: false,
    anonymousLabel: { kind: 'alias', number: 1 },
  });
  const next = await comments.create(randomUUID(), otherConfession.public_id!, {
    anonymous: true,
    body: 'Bình luận mới',
  });
  expect(commentItem.parse(next).anonymousLabel).toEqual({
    kind: 'alias',
    number: 2,
  });
  expect(
    await db.execute(
      sql`SELECT id FROM posts WHERE id IN (${own.id}, ${anonymous.id})`,
    ),
  ).toEqual([{ id: anonymous.id }]);
  expect(
    await db.execute(sql`SELECT id FROM comments WHERE id = ${doomed.id}`),
  ).toEqual([]);
  expect(
    await db.execute(sql`SELECT target_id, user_id FROM reactions`),
  ).toEqual([{ target_id: remaining.id, user_id: other }]);

  const references = [
    sql`SELECT 1 FROM posts WHERE ${user} IN (author_id, hidden_by)`,
    sql`SELECT 1 FROM comments WHERE ${user} IN (author_id, hidden_by)`,
    sql`SELECT 1 FROM anonymous_authorship WHERE user_id = ${user}`,
    sql`SELECT 1 FROM confession_aliases WHERE user_id = ${user}`,
    sql`SELECT 1 FROM reactions WHERE user_id = ${user}`,
  ];
  const completions = async () => {
    const rows = await db.execute<{
      subject: string;
      envelope: unknown;
      trace: unknown;
    }>(
      sql`SELECT subject, envelope, trace FROM outbox WHERE subject = ${erasureCompletionSubjects.content} ORDER BY id`,
    );
    return rows.map(({ subject, envelope, trace }) =>
      decodeOutboxEvent(subject, envelope, trace),
    );
  };
  for (const query of references) expect(await db.execute(query)).toEqual([]);
  const deleted = () =>
    db.execute(sql`
      SELECT envelope->'payload' AS payload FROM outbox
      WHERE subject = ${contentActivitySubjects.post_deleted}
    `);
  expect(await deleted()).toEqual([{ payload: { id: own.id } }]);
  const before = await completions();
  expect(before).toEqual([
    expect.objectContaining({
      subject: erasureCompletionSubjects.content,
      envelope: {
        event_id: expect.any(String),
        entity_id: user,
        version: 1,
        payload: { userId: user },
      },
    }),
  ]);
  await consume({ ...event, event_id: randomUUID() });
  for (const query of references) expect(await db.execute(query)).toEqual([]);
  expect(await completions()).toHaveLength(2);
  expect(await deleted()).toEqual([{ payload: { id: own.id } }]);
  expect(
    await comments.list(nil, 'comments', remaining.id, undefined, 10),
  ).toEqual(preserved);
});
