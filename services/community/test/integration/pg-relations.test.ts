import { communityRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { registerNotificationRecipientRoute } from '../../src/modules/relations/http/notification-recipient.js';
import { registerMessagingPeers } from '../../src/modules/relations/http/messaging-peers.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import { generateHandle } from '../../src/modules/accounts/domain/handles.js';
import { PgAccounts } from '../../src/modules/accounts/infrastructure/pg-accounts.js';
import { Relations } from '../../src/modules/relations/application/relations.js';
import { PgRelations } from '../../src/modules/relations/infrastructure/pg-relations.js';
import { TestRelationSettings } from '../relation-settings.js';

let db: ServiceDatabase;
let accounts: Accounts;
let relations: Relations;
const privateUsers = new Set<string>();
const notFound = { code: 'p1.not_found' };
const invalid = { code: 'p1.invalid_request' };

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(() => postgres.stop().then(() => undefined));
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 8,
      maxWaiting: 32,
      timeoutMs: 5000,
      idleTimeoutMs: 10000,
    });
    cleanup.defer(() => db.close());
    for (const name of [
      '0000_groups_permissions.sql',
      '0001_accounts.sql',
      '0010_profile_social_links.sql',
      '0012_profile_media.sql',
      '0002_groups_joining.sql',
      '0003_moderation_tags_badges.sql',
      '0004_relations.sql',
      '0005_change_events.sql',
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${name}`, import.meta.url),
        'utf8',
      );
      await db.transaction(async (tx) => {
        await tx.execute(sql.raw(migration));
      });
    }
    accounts = new Accounts(
      new PgAccounts(db),
      () => generateHandle(randomBytes),
      () => 5,
    );
    relations = new Relations(
      new PgRelations(db),
      new TestRelationSettings(privateUsers),
      (actor) => accounts.getOrCreateMine(actor),
    );
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

async function personal() {
  const user = randomUUID();
  return { user, ...(await accounts.getOrCreateMine(user)) };
}

it('giữ lượt theo dõi đang có khi bật riêng tư và chỉ chủ xử lý đơn đến', async () => {
  const [owner, earlier, pending, rejected] = await Promise.all([
    personal(),
    personal(),
    personal(),
    personal(),
  ]);
  expect(await relations.follow(earlier.user, owner.id)).toEqual({
    status: 'active',
  });
  privateUsers.add(owner.user);
  expect(await relations.follow(earlier.user, owner.id)).toEqual({
    status: 'active',
  });
  expect(await relations.follow(pending.user, owner.id)).toEqual({
    status: 'pending',
  });
  expect(await relations.follow(rejected.user, owner.id)).toEqual({
    status: 'pending',
  });
  expect(await relations.counts(owner.user, owner.id)).toEqual({
    followers: 1,
    following: 0,
  });
  expect(
    (await relations.batch(owner.user, [earlier.id, pending.id])).items,
  ).toMatchObject([{ followsMe: true }, { followsMe: false }]);
  expect(
    (await relations.list(owner.user, 'followRequests', {})).items.map(
      ({ id }) => id,
    ),
  ).toEqual([rejected.id, pending.id]);
  expect(
    (await relations.list(pending.user, 'followRequests', {})).items,
  ).toEqual([]);
  await expect(
    relations.changeFollower(earlier.user, pending.user, 'approve'),
  ).rejects.toMatchObject(notFound);
  await relations.changeFollower(owner.user, pending.user, 'approve');
  await relations.changeFollower(owner.user, pending.user, 'approve');
  await relations.changeFollower(owner.user, rejected.user, 'reject');
  await relations.changeFollower(owner.user, rejected.user, 'reject');
  expect(
    (await relations.batch(pending.user, [owner.id])).items[0]?.following,
  ).toBe('active');
  expect(
    (await relations.batch(rejected.user, [owner.id])).items[0]?.following,
  ).toBe('none');
  expect(
    (await relations.batch(owner.user, [pending.id])).items[0]?.followsMe,
  ).toBe(true);
  await relations.changeFollower(owner.user, pending.user, 'remove');
  await relations.changeFollower(owner.user, pending.user, 'remove');
  expect(
    (await relations.batch(pending.user, [owner.id])).items[0]?.following,
  ).toBe('none');
  await relations.follow(rejected.user, owner.id);
  await relations.unfollow(rejected.user, owner.id);
  expect(
    (await relations.list(owner.user, 'followRequests', {})).items,
  ).toEqual([]);
});

it('chặn tự theo dõi tại API và trigger PostgreSQL', async () => {
  const actor = await personal();
  await expect(relations.follow(actor.user, actor.id)).rejects.toMatchObject(
    invalid,
  );
  await expect(
    db.execute(sql`
    INSERT INTO follows (follower_user_id, account_id, status)
    VALUES (${actor.user}, ${actor.id}, 'pending')
  `),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
});

it('chặn xóa theo dõi hai chiều, tình bạn và lời mời, chỉ ẩn hồ sơ người chặn', async () => {
  const [a, b, c] = await Promise.all([personal(), personal(), personal()]);
  await relations.follow(a.user, b.id);
  await relations.follow(b.user, a.id);
  expect(await relations.friend(a.user, b.id)).toEqual({ status: 'outgoing' });
  expect(
    (await relations.list(b.user, 'friendRequests', {})).items,
  ).toMatchObject([{ id: a.id }]);
  expect((await relations.list(a.user, 'friendRequests', {})).items).toEqual(
    [],
  );
  expect(await relations.friend(b.user, a.id)).toEqual({ status: 'friends' });
  expect(await relations.friend(a.user, b.id)).toEqual({ status: 'friends' });
  expect((await relations.list(a.user, 'friends', {})).items).toMatchObject([
    { id: b.id },
  ]);
  await relations.friend(c.user, a.id);
  await relations.block(a.user, b.id);
  await relations.block(a.user, c.id);
  await relations.block(a.user, b.id);
  for (const [actor, target] of [
    [a, b],
    [b, a],
  ] as const) {
    await expect(relations.follow(actor.user, target.id)).rejects.toMatchObject(
      notFound,
    );
    await expect(relations.friend(actor.user, target.id)).rejects.toMatchObject(
      notFound,
    );
    expect((await relations.batch(actor.user, [target.id])).items).toEqual([
      {
        accountId: target.id,
        following: 'none',
        followsMe: false,
        friend: 'none',
        blocked: actor === a,
        muted: false,
      },
    ]);
  }
  expect((await relations.list(a.user, 'friends', {})).items).toEqual([]);
  expect((await relations.list(a.user, 'friendRequests', {})).items).toEqual(
    [],
  );
  expect(
    await db.execute(
      sql`SELECT 1 FROM friend_requests WHERE to_user_id = ${a.user}`,
    ),
  ).toEqual([]);
  expect((await relations.list(a.user, 'blocks', {})).items).toMatchObject([
    { id: c.id },
    { id: b.id },
  ]);
  await expect(accounts.byHandle(a.handle, b.user)).rejects.toMatchObject(
    notFound,
  );
  expect(await accounts.byHandle(b.handle, a.user)).toMatchObject({ id: b.id });
  await relations.unblock(a.user, b.id);
  await relations.unblock(a.user, b.id);
  expect(await accounts.byHandle(a.handle, b.user)).toMatchObject({ id: a.id });
  expect(await relations.friend(b.user, a.id)).toEqual({ status: 'outgoing' });
  await relations.unfriend(a.user, b.id);
  await relations.unfriend(a.user, b.id);
  expect((await relations.list(a.user, 'friendRequests', {})).items).toEqual(
    [],
  );
});

it('lọc cả hai hướng chặn trong trang và kiểm tra riêng tư mỗi lần đọc', async () => {
  const [owner, viewer, blocked, blocker, visible] = await Promise.all([
    personal(),
    personal(),
    personal(),
    personal(),
    personal(),
  ]);
  for (const actor of [viewer, blocked, blocker, visible]) {
    await relations.follow(actor.user, owner.id);
    await relations.follow(owner.user, actor.id);
  }
  await relations.block(viewer.user, blocked.id);
  await relations.block(blocker.user, viewer.id);
  for (const kind of ['followers', 'following'] as const) {
    const page = await relations.accountList(viewer.user, owner.id, kind, {
      limit: 1,
    });
    expect(page.items).toMatchObject([{ id: visible.id }]);
    expect(page.nextCursor).toEqual(expect.any(String));
    expect(
      await relations.accountList(viewer.user, owner.id, kind, {
        cursor: page.nextCursor!,
      }),
    ).toMatchObject({ items: [{ id: viewer.id }], nextCursor: null });
    expect(
      (await relations.accountList(owner.user, owner.id, kind, {})).items,
    ).toHaveLength(4);
  }
  const stranger = await personal();
  expect(
    (await relations.accountList(stranger.user, owner.id, 'followers', {}))
      .items,
  ).toHaveLength(4);
  privateUsers.add(owner.user);
  await expect(
    relations.accountList(stranger.user, owner.id, 'followers', {}),
  ).rejects.toMatchObject(notFound);
  await relations.follow(stranger.user, owner.id);
  await expect(
    relations.accountList(stranger.user, owner.id, 'following', {}),
  ).rejects.toMatchObject(notFound);
  await relations.block(owner.user, stranger.id);
  await expect(
    relations.accountList(stranger.user, owner.id, 'followers', {}),
  ).rejects.toMatchObject(notFound);
  await expect(
    relations.accountList(owner.user, stranger.id, 'following', {}),
  ).rejects.toMatchObject(notFound);
  expect(await relations.counts(owner.user, owner.id)).toEqual({
    followers: 4,
    following: 4,
  });
});

it('phân trang không bỏ hàng trùng thời điểm và từ chối con trỏ sai cấu trúc', async () => {
  const [owner, first, second] = await Promise.all([
    personal(),
    personal(),
    personal(),
  ]);
  await relations.follow(first.user, owner.id);
  await relations.follow(second.user, owner.id);
  await db.execute(sql`
    UPDATE follows SET created_at = '2026-12-04T12:00:00.123456Z'
    WHERE account_id = ${owner.id}
  `);
  const page = await relations.accountList(owner.user, owner.id, 'followers', {
    limit: 1,
  });
  const next = await relations.accountList(owner.user, owner.id, 'followers', {
    cursor: page.nextCursor!,
  });
  expect([...page.items, ...next.items].map(({ id }) => id)).toEqual(
    [first.id, second.id].sort().reverse(),
  );
  expect(next.nextCursor).toBeNull();
  const invalidCursor = Buffer.from(
    JSON.stringify({ created_at: 'infinity', id: first.id }),
  ).toString('base64url');
  await expect(
    relations.accountList(owner.user, owner.id, 'followers', {
      cursor: invalidCursor,
    }),
  ).rejects.toMatchObject(invalid);
});

it('theo dõi và tắt tiếng trang độc lập, lô giữ thứ tự và bỏ mã không hoạt động', async () => {
  const actor = await personal();
  const other = await personal();
  const inactive = await personal();
  const page = await accounts.createPage(
    {
      type: 'confession_page',
      handle: 'trang_t125',
      displayName: 'Trang thử',
      ownerUserId: other.user,
      schoolId: null,
      groupId: null,
      bio: '',
    },
    [],
  );
  privateUsers.add(other.user);
  await db.execute(
    sql`UPDATE accounts SET status = 'deactivated' WHERE id = ${inactive.id}`,
  );
  await expect(relations.follow(actor.user, inactive.id)).rejects.toMatchObject(
    notFound,
  );
  await expect(relations.friend(actor.user, page.id)).rejects.toMatchObject(
    invalid,
  );
  await expect(relations.block(actor.user, page.id)).rejects.toMatchObject(
    invalid,
  );
  expect(await relations.follow(actor.user, page.id)).toEqual({
    status: 'active',
  });
  await relations.mute(actor.user, page.id);
  await relations.mute(actor.user, page.id);
  expect((await relations.list(actor.user, 'mutes', {})).items).toMatchObject([
    { id: page.id },
  ]);
  expect(await relations.counts(actor.user, page.id)).toEqual({
    followers: 1,
    following: 0,
  });
  expect(
    await relations.batch(actor.user, [
      other.id,
      inactive.id,
      page.id,
      '019aeabc-0000-7000-8000-000000000099',
    ]),
  ).toEqual({
    items: [
      {
        accountId: other.id,
        following: 'none',
        followsMe: false,
        friend: 'none',
        blocked: false,
        muted: false,
      },
      {
        accountId: page.id,
        following: 'active',
        followsMe: false,
        friend: 'none',
        blocked: false,
        muted: true,
      },
    ],
  });
  await relations.unfollow(actor.user, page.id);
  await relations.unfollow(actor.user, page.id);
  expect((await relations.batch(actor.user, [page.id])).items[0]).toMatchObject(
    { following: 'none', muted: true },
  );
  await relations.unmute(actor.user, page.id);
  await relations.unmute(actor.user, page.id);
  expect((await relations.list(actor.user, 'mutes', {})).items).toEqual([]);
});

it('lời mời bạn đồng thời tạo đúng một tình bạn và không để lại đơn', async () => {
  const [a, b] = await Promise.all([personal(), personal()]);
  const results = await Promise.all([
    relations.friend(a.user, b.id),
    relations.friend(b.user, a.id),
  ]);
  expect(results.map(({ status }) => status).sort()).toEqual([
    'friends',
    'outgoing',
  ]);
  expect(
    await db.execute(sql`
    SELECT user_low FROM friendships
    WHERE user_low = LEAST(${a.user}::uuid, ${b.user}::uuid)
      AND user_high = GREATEST(${a.user}::uuid, ${b.user}::uuid)
  `),
  ).toHaveLength(1);
  expect(
    await db.execute(sql`
    SELECT 1 FROM friend_requests WHERE from_user_id IN (${a.user}, ${b.user})
  `),
  ).toEqual([]);
});

it('20 tài khoản theo dõi đồng thời cho số đếm chính xác', async () => {
  const owner = await personal();
  await Promise.all(
    Array.from({ length: 20 }, () => relations.follow(randomUUID(), owner.id)),
  );
  expect(await relations.counts(owner.user, owner.id)).toEqual({
    followers: 20,
    following: 0,
  });
});

it('chặn đồng thời với theo dõi không để lại lượt theo dõi', async () => {
  const [a, b] = await Promise.all([personal(), personal()]);
  const [block, follow] = await Promise.allSettled([
    relations.block(a.user, b.id),
    relations.follow(b.user, a.id),
  ]);
  expect(block.status).toBe('fulfilled');
  if (follow.status === 'rejected')
    expect(follow.reason).toMatchObject(notFound);
  expect(await relations.counts(a.user, a.id)).toEqual({
    followers: 0,
    following: 0,
  });
});

it('tuyến SERVICE loại tài khoản thiếu, đã tắt, bị tắt tiếng, bị chặn và chính mình', async () => {
  const [from, to] = await Promise.all([personal(), personal()]);
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerNotificationRecipientRoute(
          server,
          db,
          async (token) => token || undefined,
        ),
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const request = (
      recipientId: string,
      actorId?: string,
      token = 'notification',
    ) =>
      app.server.inject({
        url:
          communityRoutes.notificationRecipient.path +
          '?' +
          new URLSearchParams({
            recipientId,
            ...(actorId && { actorId }),
          }).toString(),
        headers: { 'x-service-token': token },
      });
    expect((await request(to.user, from.user, 'gateway')).statusCode).toBe(401);
    expect((await request(to.user)).json()).toEqual({ allowed: true });
    expect((await request(to.user, from.user)).json()).toEqual({
      allowed: true,
    });
    expect((await request(to.user, to.user)).json()).toEqual({
      allowed: false,
    });
    expect((await request(randomUUID(), from.user)).json()).toEqual({
      allowed: false,
    });
    expect((await request(to.user, randomUUID())).json()).toEqual({
      allowed: false,
    });
    await db.execute(sql`INSERT INTO mutes (muter_user_id, account_id)
      SELECT ${to.user}, id FROM accounts WHERE user_id = ${from.user}`);
    expect((await request(to.user, from.user)).json()).toEqual({
      allowed: false,
    });
    expect((await request(from.user, to.user)).json()).toEqual({
      allowed: true,
    });
    await db.execute(
      sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${from.user}, ${to.user})`,
    );
    expect((await request(from.user, to.user)).json()).toEqual({
      allowed: false,
    });
    expect((await request(to.user, from.user)).json()).toEqual({
      allowed: false,
    });
    await db.execute(
      sql`UPDATE accounts SET status = 'deactivated' WHERE user_id = ${to.user}`,
    );
    expect((await request(to.user)).json()).toEqual({ allowed: false });
  } finally {
    await app.close();
  }
});

it('chỉ phân giải hồ sơ cá nhân có quyền cho Messaging và hiện diện bạn bè cho Realtime', async () => {
  const [viewer, peer, outsider] = await Promise.all([
    personal(),
    personal(),
    personal(),
  ]);
  await db.execute(sql`INSERT INTO friendships (user_low, user_high)
    VALUES (least(${viewer.user}::uuid, ${peer.user}::uuid), greatest(${viewer.user}::uuid, ${peer.user}::uuid))`);
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerMessagingPeers(
          server,
          db,
          async (token) => token,
          () => ({ members: 20, pageSize: 10 }),
          () => 10,
        ),
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const send = (url: string, caller: string, payload: object) =>
      app.server.inject({
        method: 'POST',
        url,
        headers: { 'x-service-token': caller },
        payload: { actorId: viewer.user, ...payload },
      });
    const lookup = (payload: object, caller = 'messaging') =>
      send(communityRoutes.messagingPeers.path, caller, payload);
    const presence = () =>
      send(communityRoutes.realtimePresence.path, 'realtime', {
        userIds: [peer.user, outsider.user],
      });
    expect(
      (await lookup({ accountIds: [peer.id] }, 'gateway')).statusCode,
    ).toBe(401);
    expect(
      (await lookup({ accountIds: [peer.id, randomUUID()] })).json().peers,
    ).toMatchObject([{ userId: peer.user, accountId: peer.id }]);
    expect(
      (await lookup({ userIds: [peer.user], conversationRoster: true })).json()
        .peers[0].profile,
    ).toMatchObject({
      accountId: peer.id,
      handle: peer.handle,
      avatarMediaId: null,
    });
    expect((await presence()).json()).toEqual({ userIds: [peer.user] });
    await db.execute(
      sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${peer.user}, ${viewer.user})`,
    );
    await db.execute(
      sql`UPDATE accounts SET status = 'deactivated' WHERE id = ${outsider.id}`,
    );
    expect(
      (await lookup({ accountIds: [peer.id, outsider.id] })).json(),
    ).toEqual({ peers: [] });
    const filtered = (
      await lookup({
        userIds: [peer.user, outsider.user],
        conversationRoster: true,
      })
    ).json().peers;
    expect(
      filtered.map((entry: { profile?: unknown }) => entry.profile),
    ).toEqual([undefined, undefined]);
    expect((await presence()).json()).toEqual({ userIds: [] });
  } finally {
    await app.close();
  }
});
