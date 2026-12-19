import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { confessionId, mediaPostPublished, postId } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { writeExportPart } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it, vi } from 'vitest';
import { listPage } from '../../src/modules/posts/application/posts.js';
import { PgPosts } from '../../src/modules/posts/infrastructure/pg-posts.js';
import {
  projectAudience,
  publicViewer,
} from '../../src/modules/posts/infrastructure/audience.js';
import { PgComments } from '../../src/modules/comments/infrastructure/pg-comments.js';
import { PgReactions } from '../../src/modules/reactions/infrastructure/pg-reactions.js';
import { PgEvidence } from '../../src/modules/moderation/infrastructure/pg-evidence.js';
import { exportProjection } from '../../src/export-projection.js';
import { eraseUser } from '../../src/modules/erasure/infrastructure/pg-erasure.js';

const owner = '01900000-0000-7000-8000-000000000011';
const admin = '01900000-0000-7000-8000-000000000012';
const nil = '00000000-0000-0000-0000-000000000000';

it('lập chỉ mục hashtag, tìm bài theo quyền và giữ mục lưu riêng', async ({
  onTestFinished,
}) => {
  const postgres = await startPostgres();
  onTestFinished(async () => {
    await postgres.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 2,
    maxWaiting: 8,
    timeoutMs: 5000,
    idleTimeoutMs: 1000,
  });
  onTestFinished(() => db.close());
  const { readdir } = await import('node:fs/promises');
  for (const file of (
    await readdir(new URL('../../src/db/migrations/', import.meta.url))
  ).sort())
    await migrate(db, file);

  const schoolId = randomUUID();
  const viewer = randomUUID();
  const other = randomUUID();
  const key = 'school:' + schoolId;
  const scope = {
    schoolId,
    key,
    scopeType: 'school',
    scopeId: schoolId,
    spaceId: null,
  } as const;
  let hasSchool = true;
  let blocked = false;
  const posts = new PgPosts(
    db,
    () => 60,
    undefined,
    undefined,
    async (actor) => ({
      ...publicViewer,
      followingUserIds: actor === viewer ? [owner] : [],
      keys:
        actor === owner || (actor === viewer && hasSchool)
          ? ['public', key]
          : ['public'],
      blockedUserIds:
        actor === viewer && blocked
          ? [owner]
          : actor === owner && blocked
            ? [viewer]
            : [],
    }),
    () => 2,
  );

  const anonymous = await posts.create(
    owner,
    { body: 'Cách tìm kiếm #Đề_Thi #de_thi', anonymous: true },
    null,
    undefined,
    scope,
  );
  const named = await posts.create(
    owner,
    { body: 'Tìm kiếm #Đề_Thi', anonymous: false },
    'Tác giả bí mật',
    undefined,
    scope,
  );
  const old = await posts.create(
    owner,
    { body: 'Ngoài cửa sổ #Đề_Thi', anonymous: false },
    'Tên',
    undefined,
    scope,
  );
  await db.execute(
    sql`UPDATE posts SET created_at = now() - interval '2 days' WHERE id = ${old.id}`,
  );
  const following = await posts.listFollowing(viewer, undefined, 10);
  expect(following.map(({ post }) => post.id)).toEqual([named.id, old.id]);
  expect(await posts.listFollowing(other, undefined, 10)).toEqual([]);
  expect(
    (await posts.listFollowing(viewer, following[0]!.position, 10)).map(
      ({ post }) => post.id,
    ),
  ).toEqual([old.id]);
  blocked = true;
  expect(await posts.listFollowing(viewer, undefined, 10)).toEqual([]);
  blocked = false;
  const tag = { kind: 'tag', key: 'de_thi' } as const;
  const saved = { kind: 'saved' } as const;
  const first = (await posts.listCollection(viewer, undefined, 1, tag))[0]!;
  expect(
    await posts.listCollection(viewer, first.position, 10, tag),
  ).toHaveLength(2);
  expect(await posts.listCollection(other, undefined, 10, tag)).toEqual([]);
  expect(await posts.trending(other, schoolId, 24, 10)).toBeUndefined();
  expect(await posts.trending(viewer, schoolId, 24, 10)).toEqual([
    { key: 'de_thi', display: 'Đề_Thi', count: 2 },
  ]);
  expect(
    (await posts.search(viewer, 'tim kiem', 5)).map(({ id }) => id),
  ).toEqual(expect.arrayContaining([named.id, anonymous.id]));
  expect(await posts.search(other, 'tim kiem', 5)).toEqual([]);
  expect(await posts.search(viewer, 'Tác giả bí mật', 5)).toEqual([]);

  expect(await posts.setSaved(other, anonymous.id, true)).toBe(false);
  expect(await posts.setSaved(viewer, anonymous.id, true)).toBe(true);
  expect(await posts.read(viewer, anonymous.id)).toMatchObject({ saved: true });
  expect(await posts.read(owner, anonymous.id)).toMatchObject({ saved: false });
  expect(
    (await posts.search(viewer, 'tim kiem', 5)).find(
      ({ id }) => id === anonymous.id,
    ),
  ).toMatchObject({ saved: true });
  expect(
    (await posts.listCollection(viewer, undefined, 10, tag)).find(
      ({ post }) => post.id === anonymous.id,
    )?.post,
  ).toMatchObject({ saved: true });
  const exported = await db.execute(exportProjection(viewer).savedPosts);
  expect(exported).toEqual([
    { post_id: anonymous.id, saved_at: expect.anything() },
  ]);
  expect(await posts.setSaved(viewer, anonymous.id, true)).toBe(true);
  expect(await db.execute(exportProjection(viewer).savedPosts)).toEqual(
    exported,
  );
  const exportId = randomUUID();
  const event = {
    event_id: exportId,
    entity_id: exportId,
    version: 1,
    payload: {
      userId: viewer,
      deadline: new Date(Date.now() + 60_000).toISOString(),
    },
  };
  const parts: unknown[] = [];
  const storage = {
    async headObject() {
      return undefined;
    },
    async putStream(_key: string, stream: AsyncIterable<Uint8Array>) {
      const chunks: Uint8Array[] = [];
      for await (const chunk of stream) chunks.push(chunk);
      parts.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    },
    async deleteObject() {},
  };
  await writeExportPart(db, storage, 'content', exportProjection, event);
  await writeExportPart(db, storage, 'content', exportProjection, event);
  expect(parts).toEqual([
    expect.objectContaining({
      savedPosts: [{ post_id: anonymous.id, saved_at: expect.any(String) }],
    }),
  ]);
  expect(JSON.stringify(parts)).not.toContain(owner);
  await posts.setSaved(other, anonymous.id, false);
  expect(await posts.listCollection(other, undefined, 10, saved)).toEqual([]);
  expect(await posts.setSaved(viewer, named.id, true)).toBe(true);
  const bookmark = (
    await posts.listCollection(viewer, undefined, 1, saved)
  )[0]!;
  expect(bookmark.post.saved).toBe(true);
  expect(
    await posts.listCollection(viewer, bookmark.position, 1, saved),
  ).toHaveLength(1);

  blocked = true;
  expect(await posts.search(viewer, 'tim kiem', 5)).toEqual([
    expect.objectContaining({ id: anonymous.id, author: null, mine: false }),
  ]);
  expect(
    (await posts.listCollection(viewer, undefined, 10, tag)).map(
      ({ post }) => post.id,
    ),
  ).toEqual([anonymous.id]);
  expect(await posts.trending(viewer, schoolId, 24, 10)).toEqual([
    { key: 'de_thi', display: 'Đề_Thi', count: 1 },
  ]);
  expect(
    (await posts.listCollection(viewer, undefined, 10, saved)).map(
      ({ post }) => post.id,
    ),
  ).toEqual([anonymous.id]);
  hasSchool = false;
  expect(await posts.listCollection(viewer, undefined, 10, saved)).toEqual([]);
  hasSchool = true;
  expect(await posts.edit(owner, anonymous.id, 'Cách tìm kiếm #Mới')).toBe(
    true,
  );
  expect(await posts.listCollection(viewer, undefined, 10, tag)).toEqual([]);
  expect((await posts.search(viewer, '#moi', 5))[0]?.hashtags).toEqual([
    { key: 'moi', display: 'Mới' },
  ]);
  const eventId = randomUUID();
  await eraseUser(db, viewer, eventId);
  await eraseUser(db, viewer, eventId);
  expect(await db.execute(exportProjection(viewer).savedPosts)).toEqual([]);
  expect(await posts.setSaved(viewer, anonymous.id, true)).toBe(false);
}, 120_000);

it('lọc cùng phạm vi cho feed, bài, bình luận, cảm xúc và báo cáo', async ({
  onTestFinished,
}) => {
  const postgres = await startPostgres();
  onTestFinished(async () => {
    await postgres.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 16,
    timeoutMs: 5000,
    idleTimeoutMs: 1000,
  });
  onTestFinished(() => db.close());
  const dir = new URL('../../src/db/migrations/', import.meta.url);
  const { readdir } = await import('node:fs/promises');
  for (const file of (await readdir(dir))
    .filter((name) => name.endsWith('.sql'))
    .sort())
    await migrate(db, file);

  const schoolId = randomUUID();
  const otherSchoolId = randomUUID();
  const groupId = randomUUID();
  const spaceId = randomUUID();
  const accountId = randomUUID();
  const member = randomUUID();
  const schoolmate = randomUUID();
  const outsider = randomUUID();
  const follower = randomUUID();
  const blocked = randomUUID();
  const changed = new Map<string, typeof publicViewer>();
  const school = 'school:' + schoolId;
  const groupPublic = `group:${groupId}:public`;
  const groupMembers = `group:${groupId}:members`;
  const followers = 'followers:' + accountId;
  const memberKeys = ['public', school, groupPublic, groupMembers];
  const set = (
    userId: string,
    keys: string[],
    spaces: string[] = [],
    blockedUserIds: string[] = [],
    revision = 1,
  ) =>
    changed.set(userId, {
      ...publicViewer,
      keys,
      spaces,
      blockedUserIds,
      revision,
    });
  set(owner, [...memberKeys, followers], [spaceId], [blocked]);
  set(member, memberKeys, [spaceId]);
  set(schoolmate, ['public', school, groupPublic]);
  set(outsider, ['public', 'school:' + otherSchoolId]);
  set(follower, ['public', followers]);
  set(blocked, [...memberKeys, followers], [spaceId], [owner]);
  const lookup = vi.fn(
    async (userId: string) => changed.get(userId) ?? publicViewer,
  );
  const posts = new PgPosts(db, () => 60, undefined, undefined, lookup);
  const comments = new PgComments(db, () => 60, undefined, lookup);
  const reactions = new PgReactions(db, lookup);
  const evidence = new PgEvidence(db, undefined, lookup);
  const make = (
    key: string,
    scopeType: 'school' | 'group' | null,
    scopeId: string | null,
    space: string | null = null,
    numberSchool = schoolId,
  ) =>
    posts.create(
      owner,
      { body: key, anonymous: key !== followers },
      key === followers ? 'Tác giả' : null,
      undefined,
      { key, scopeType, scopeId, schoolId: numberSchool, spaceId: space },
    );
  const publicPost = await make('public', null, null);
  const schoolPost = await make(school, 'school', schoolId);
  const publicGroupPost = await make(groupPublic, 'group', groupId);
  const groupPost = await make(groupMembers, 'group', groupId);
  const spacePost = await make(groupMembers, 'group', groupId, spaceId);
  const followerPost = await make(followers, null, null);
  const profile = {
    kind: 'profile',
    accountId: randomUUID(),
    ownerId: owner,
  } as const;
  expect(
    (await posts.listCollection(follower, undefined, 10, profile)).map(
      ({ post }) => post.id,
    ),
  ).toEqual([followerPost.id]);
  expect(await posts.listCollection(blocked, undefined, 10, profile)).toEqual(
    [],
  );
  expect(await posts.guestPreview(publicPost.id, () => false)).toBeUndefined();
  expect(
    await posts.guestPreview(publicPost.id, (id) => id === schoolId),
  ).toEqual({
    id: publicPost.id,
    body: 'public',
    author: null,
    confessionNumber: publicPost.confessionNumber,
  });
  expect(await posts.guestPreview(schoolPost.id, () => true)).toBeUndefined();
  expect(await posts.guestPreview(followerPost.id, () => true)).toBeUndefined();
  const all = [
    publicPost,
    schoolPost,
    publicGroupPost,
    groupPost,
    spacePost,
    followerPost,
  ];
  const views = [
    [member, all.slice(0, 5)],
    [schoolmate, all.slice(0, 3)],
    [outsider, [publicPost]],
    [follower, [publicPost, followerPost]],
    // D-052: người bị chặn vẫn thấy bài ẩn danh, chỉ mất bài có tên.
    [blocked, all.slice(0, 5)],
  ] as const;
  for (const [viewer, visible] of views) {
    const expected = new Set(visible.map((post) => post.id));
    expect(
      new Set(
        (await posts.list(viewer, undefined, 20, 'visible')).map(
          ({ post }) => post.id,
        ),
      ),
    ).toEqual(expected);
    for (const post of all) {
      expect(!!(await posts.read(viewer, post.id))).toBe(expected.has(post.id));
      expect(
        !!(await comments.list(viewer, 'comments', post.id, undefined, 10)),
      ).toBe(expected.has(post.id));
    }
    expect(
      new Set(
        (
          await reactions.list(viewer, { posts: all.map(({ id }) => id) }, [
            'like',
          ])
        ).map(({ id }) => id),
      ),
    ).toEqual(expected);
  }
  expect(
    await evidence.version({
      targetType: 'post',
      targetId: spacePost.id,
      reporterId: schoolmate,
    }),
  ).toBe('not_found');
  for (const [post, scope] of [
    [publicPost, { tier: 'platform' }],
    [schoolPost, { tier: 'school', scopeId: schoolId }],
    [spacePost, { tier: 'group', scopeId: groupId }],
  ] as const) {
    expect(
      await evidence.hold({
        caseId: randomUUID(),
        targetType: 'post',
        targetId: post.id,
        reporterId: member,
        version: 1,
      }),
    ).toMatchObject({ available: true, scope });
  }
  expect(publicPost).toMatchObject({ author: null, confessionNumber: 1 });
  expect(confessionId.parse(publicPost.id)).toBe(publicPost.id);
  expect(schoolPost.confessionNumber).toBe(2);
  expect(spacePost.confessionNumber).toBe(5);
  expect(await posts.remove(owner, groupPost.id)).toBe(true);
  expect((await make(school, 'school', schoolId)).confessionNumber).toBe(6);
  expect(
    (
      await make(
        'school:' + otherSchoolId,
        'school',
        otherSchoolId,
        null,
        otherSchoolId,
      )
    ).confessionNumber,
  ).toBe(1);
  await comments.create(member, schoolPost.id, {
    anonymous: false,
    displayName: 'Thành viên',
    body: 'Bình luận',
  });
  expect((await posts.read(owner, schoolPost.id))?.commentCount).toBe(1);
  await projectAudience(db, lookup, {
    version: 1,
    payload: { userId: member },
  });
  set(member, ['public'], [], [], 2);
  expect(await posts.read(member, schoolPost.id)).toBeUndefined();
  expect(
    await comments.list(member, 'comments', schoolPost.id, undefined, 10),
  ).toBeUndefined();
  await projectAudience(db, lookup, {
    version: 2,
    payload: { userId: member },
  });
  lookup.mockClear();
  await projectAudience(db, lookup, {
    version: 1,
    payload: { userId: member },
  });
  await projectAudience(db, lookup, {
    version: 2,
    payload: { userId: member },
  });
  expect(lookup).not.toHaveBeenCalled();
  expect(
    await db.execute(
      sql`SELECT revision::integer, keys FROM viewer_audiences WHERE user_id = ${member}`,
    ),
  ).toEqual([{ revision: 2, keys: ['public'] }]);
}, 180_000);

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
  const [row] = await db.execute<{
    id: string;
    public_id: string;
    author_id: string;
  }>(sql`
    SELECT id, public_id, author_id FROM posts WHERE (id = ${id} OR public_id = ${id}) AND anonymous
  `);
  expect(row?.author_id).toBe(nil);
  expect(await authorship(db, row!.id)).toEqual([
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
    '0010_post_audiences.sql',
    '0011_post_discovery.sql',
    '0013_stories.sql',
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
  expect(confessionId.parse(secret.id)).toBe(secret.id);
  const [stored] = await db.execute<{ id: string }>(
    sql`SELECT id FROM posts WHERE public_id = ${secret.id}`,
  );
  const secretInternalId = postId.parse(stored?.id);
  expect(await posts.read(owner, secretInternalId)).toBeUndefined();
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
  const profile = { accountId: randomUUID(), ownerId: owner };
  const profilePosts = await posts.listCollection(admin, undefined, 10, {
    kind: 'profile',
    ...profile,
  });
  expect(profilePosts.map(({ post }) => post.id)).toEqual([named.id]);
  expect(profilePosts[0]?.post.saved).toBe(false);
  expect((await posts.guestProfilePosts(profile, 1))[0]).not.toHaveProperty(
    'saved',
  );
  expect(
    (await posts.guestProfilePosts(profile, 1)).map(({ id }) => id),
  ).toEqual([named.id]);
  expect(await posts.guestProfilePosts(profile, 0)).toEqual([]);
  expect(await posts.guestPreview(secret.id, () => true)).toBeUndefined();
  const exact = '2026-12-03T09:47:31.123Z';
  await db.execute(sql`UPDATE posts SET created_at = ${exact}::timestamptz`);
  const listed = await posts.list(owner, undefined, 10, 'visible');
  expect(listed.find(({ post }) => post.id === secret.id)).toMatchObject({
    post: { createdAt: '2026-12-03T09:00:00.000Z', author: null, mine: true },
    position: { id: secretInternalId, createdAt: exact },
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
  expect(first.next).toEqual({
    id: first.items[0]?.id === secret.id ? secretInternalId : named.id,
    createdAt: exact,
  });
  const second = await listPage(posts, admin, first.next, 1, 'visible');
  expect(second.next).toBeUndefined();
  expect([...first.items, ...second.items].map(({ id }) => id).sort()).toEqual(
    [secret.id, named.id].sort(),
  );
  expect(await posts.moderate(admin, secret.id, true)).toBe(true);
  expect(await posts.moderate(owner, secret.id, true)).toBe(true);
  expect(
    await db.execute(
      sql`SELECT hidden_by FROM posts WHERE id = ${secretInternalId}`,
    ),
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
  expect(await authorship(db, secretInternalId)).toEqual([]);
  const another = await posts.create(
    owner,
    { body: 'Bài thứ hai', anonymous: true },
    null,
  );
  expect(
    await posts.remove(owner, await storedConfessionId(db, another.id)),
  ).toBe(true);
  expect(
    await db.execute(
      sql`SELECT 1 FROM anonymous_authorship a JOIN posts p ON p.id = a.content_id WHERE p.public_id = ${another.id}`,
    ),
  ).toEqual([]);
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
      '0010_post_audiences.sql',
      '0011_post_discovery.sql',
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
