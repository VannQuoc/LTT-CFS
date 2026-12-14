import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  accountPermissionsChangedPayload,
  communityRoutes,
  communityAccountPermissionsChanged,
  newPageAccount,
  settingsRegistry,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { beforeAll, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import type { PageInput } from '../../src/modules/accounts/application/accounts.js';
import { PgProfiles } from '../../src/modules/accounts/infrastructure/pg-profiles.js';
import { registerGuestShares } from '../../src/modules/accounts/http/guest-shares.js';
import { registerMentionLookup } from '../../src/modules/relations/http/mention-lookup.js';
import { guestShares } from '../../src/modules/accounts/infrastructure/pg-guest-shares.js';
import { generateHandle } from '../../src/modules/accounts/domain/handles.js';
import {
  findManagerPermission,
  PgAccounts,
} from '../../src/modules/accounts/infrastructure/pg-accounts.js';

const limits = {
  reserveDays: settingsRegistry['community.handle.reserveDays'].default,
  reserved: settingsRegistry['community.handle.reserved'].default,
  displayNameMaxLength:
    settingsRegistry['community.profile.displayNameMaxLength'].default,
  bioMaxLength: settingsRegistry['community.profile.bioMaxLength'].default,
  maxManagers: settingsRegistry['community.account.maxManagers'].default,
};
let db: ServiceDatabase;
let accounts: Accounts;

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
      '0002_groups_joining.sql',
      '0003_moderation_tags_badges.sql',
      '0004_relations.sql',
      '0005_change_events.sql',
      '0008_manager_permissions.sql',
      '0010_profile_social_links.sql',
      '0011_guest_shares.sql',
      '0012_profile_media.sql',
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
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

function pageInput(handle: string, options: Partial<PageInput> = {}) {
  return newPageAccount.parse({
    type: 'group_page',
    handle,
    displayName: 'Trang thử',
    ownerUserId: randomUUID(),
    ...options,
  });
}

async function createGroups() {
  const [school] = await db.execute<{ id: string }>(sql`
    INSERT INTO groups (type, name) VALUES ('school', 'Trường thử') RETURNING id
  `);
  const [classGroup] = await db.execute<{ id: string }>(sql`
    INSERT INTO groups (type, name, parent_id, school_id)
    VALUES ('class', 'Lớp thử', ${school!.id}, ${school!.id}) RETURNING id
  `);
  return { school: school!.id, classGroup: classGroup!.id };
}

it('áp dụng trường, theo dõi hai chiều, bạn bè và tắt nhắc tên theo tùy chọn mới nhất', async () => {
  const { school } = await createGroups();
  const actor = randomUUID();
  const recipient = randomUUID();
  const actorAccount = randomUUID();
  const recipientAccount = randomUUID();
  const suffix = actor.slice(0, 8);
  await db.execute(sql`INSERT INTO accounts (id, type, user_id, handle, display_name)
    VALUES (${actorAccount}, 'personal', ${actor}, ${'actor' + suffix}, 'Người viết'),
      (${recipientAccount}, 'personal', ${recipient}, ${'receiver' + suffix}, 'Người nhận')`);
  let preference: string | undefined;
  const app = await createServiceApp(
    {
      routes(server) {
        registerMentionLookup(
          server,
          db,
          async () => 'content',
          async () =>
            preference === undefined
              ? undefined
              : { 'privacy.allowMentions': preference },
        );
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  try {
    const lookup = async () => {
      const response = await app.server.inject({
        method: 'POST',
        url: communityRoutes.mentionLookup.path,
        headers: { 'x-service-token': 'fake' },
        payload: {
          entries: [
            { key: 0, actorId: actor, target: { accountId: recipientAccount } },
          ],
        },
      });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    expect(await lookup()).toEqual([]);
    await db.execute(sql`INSERT INTO memberships (group_id, user_id)
      VALUES (${school}, ${actor}), (${school}, ${recipient})`);
    expect(await lookup()).toMatchObject([{ id: recipientAccount }]);
    preference = 'off';
    expect(await lookup()).toEqual([]);
    preference = 'mutuals';
    await db.execute(sql`INSERT INTO follows (follower_user_id, account_id, status, approved_at)
      VALUES (${actor}, ${recipientAccount}, 'active', now())`);
    expect(await lookup()).toEqual([]);
    await db.execute(sql`INSERT INTO follows (follower_user_id, account_id, status, approved_at)
      VALUES (${recipient}, ${actorAccount}, 'active', now())`);
    expect(await lookup()).toMatchObject([{ id: recipientAccount }]);
    preference = 'friends';
    expect(await lookup()).toEqual([]);
    const [low, high] = [actor, recipient].sort();
    await db.execute(
      sql`INSERT INTO friendships VALUES (${low}, ${high}, now())`,
    );
    expect(await lookup()).toMatchObject([{ id: recipientAccount }]);
    await db.execute(
      sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${recipient}, ${actor})`,
    );
    expect(await lookup()).toEqual([]);
  } finally {
    await app.close();
  }
});

it('tạo tài khoản khi gọi lần đầu, lặp lại giữ nguyên UUIDv7 và hồ sơ mặc định', async () => {
  const user = randomUUID();
  const first = await accounts.getOrCreateMine(user);
  expect(first).toMatchObject({
    type: 'personal',
    handle: expect.stringMatching(/^u[a-z2-7]{10}$/u),
    bio: '',
    schoolId: null,
    handleChangedAt: null,
  });
  expect(first.id).toMatch(/^[a-f0-9-]{14}7/u);
  expect(first.id).not.toBe(user);
  expect(first.displayName).toBe(first.handle);
  expect(await accounts.getOrCreateMine(user)).toEqual(first);
});

it('chỉ trả liên kết cho đúng người xem, chặn hai chiều và không dùng trường tự khai', async () => {
  const user = randomUUID();
  const other = randomUUID();
  const { handle } = await accounts.getOrCreateMine(user);
  const github = {
    platform: 'github',
    url: 'https://github.com/member',
    visible: true,
  } as const;
  const hidden = {
    ...github,
    url: 'https://github.com/hidden',
    visible: false,
  };
  const linkLimits = {
    ...limits,
    socialLinks: { max: 2, hosts: { github: ['github.com'] } },
  };
  await expect(
    accounts.updateMine(
      user,
      {
        socialLinks: [{ ...github, url: 'https://github.com.example.test/x' }],
      },
      linkLimits,
    ),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await expect(
    accounts.updateMine(
      user,
      {
        socialLinks: [{ ...github, url: 'http://github.com/member' }],
      },
      linkLimits,
    ),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await expect(
    accounts.updateMine(
      user,
      {
        socialLinks: [github, hidden],
        bio: 'Giới thiệu',
      },
      linkLimits,
    ),
  ).resolves.toMatchObject({ socialLinks: [github, hidden] });
  const restricted = new PgProfiles(db, async () => ({
    visibility: 'school',
    socialLinks: 'public',
  }));
  await expect(restricted.read(handle, null)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await expect(restricted.read(handle, other)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await expect(restricted.read(handle, user)).resolves.toMatchObject({
    socialLinks: [github, hidden],
  });
  const open = new PgProfiles(db, async () => ({
    visibility: 'public',
    socialLinks: 'signed_in',
  }));
  await expect(open.read(handle, null)).resolves.not.toHaveProperty(
    'socialLinks',
  );
  await expect(open.read(handle, other)).resolves.toMatchObject({
    socialLinks: [github],
    schoolId: null,
  });
  await db.execute(
    sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${other}, ${user})`,
  );
  await expect(open.read(handle, other)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
});

it('chỉ chủ liên kết thu hồi được và mã hết hạn không phân giải', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  const account = await accounts.getOrCreateMine(owner);
  const profiles = new PgProfiles(db, async () => ({
    visibility: 'public',
    socialLinks: 'public',
  }));
  const app = await createServiceApp(
    {
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
      routes(server) {
        registerGuestShares(
          server,
          {
            verifyService: async (token) =>
              token === 'gateway' ? 'gateway' : undefined,
            verifyAccess: async (token) =>
              token === owner || token === other
                ? { userId: token }
                : undefined,
          },
          guestShares(db),
          profiles,
          () => 2,
        );
      },
    },
    createLogger('silent'),
  );
  try {
    const base = '/internal/v1/community/guest-shares';
    const gateway = { 'x-service-token': 'gateway' };
    const issue = () =>
      app.server.inject({
        method: 'POST',
        url: base,
        headers: { ...gateway, authorization: 'Bearer ' + owner },
        payload: { kind: 'profile', id: account.id },
      });
    const created = await issue();
    expect(created.statusCode).toBe(201);
    const url = base + '/' + created.json<{ token: string }>().token;
    const resolve = (url: string) =>
      app.server.inject({ method: 'GET', url, headers: gateway });
    const revoke = (actor: string) =>
      app.server.inject({
        method: 'DELETE',
        url,
        headers: { ...gateway, authorization: 'Bearer ' + actor },
      });
    expect((await resolve(url)).statusCode).toBe(200);
    expect((await revoke(other)).statusCode).toBe(404);
    expect((await revoke(owner)).statusCode).toBe(204);
    expect((await resolve(url)).statusCode).toBe(404);
    const second = await issue();
    await db.execute(sql`UPDATE guest_shares SET expires_at = statement_timestamp()
      WHERE owner_id = ${account.id}`);
    expect(
      (await resolve(base + '/' + second.json<{ token: string }>().token))
        .statusCode,
    ).toBe(404);
  } finally {
    await app.close();
  }
});

it('tra vai trò theo đúng trang và ghi sự kiện ở mỗi lần đổi người quản lý', async () => {
  const input = pageInput('trang_quyen');
  const page = await accounts.createPage(input, limits.reserved);
  const user = randomUUID();
  const other = await accounts.createPage(
    pageInput('trang_khac'),
    limits.reserved,
  );
  const confession = await accounts.createPage(
    pageInput('trang_confession', {
      type: 'confession_page',
      ownerUserId: user,
    }),
    limits.reserved,
  );
  expect(await findManagerPermission(db, user, confession.id)).toBeNull();
  expect(await findManagerPermission(db, user, page.id)).toBeNull();
  await accounts.addManager(input.ownerUserId, page.id, user, 'editor', 10);
  expect(await findManagerPermission(db, user, page.id)).toEqual({
    role: 'editor',
    displayName: page.displayName,
  });
  expect(await findManagerPermission(db, user, other.id)).toBeNull();
  await accounts.changeManagerRole(input.ownerUserId, page.id, user, 'admin');
  expect(await findManagerPermission(db, user, page.id)).toMatchObject({
    role: 'admin',
  });
  await accounts.removeManager(input.ownerUserId, page.id, user);
  expect(await findManagerPermission(db, user, page.id)).toBeNull();
  const events = await db.execute<{ payload: unknown; version: number }>(sql`
    SELECT envelope->'payload' AS payload, (envelope->>'version')::int AS version
    FROM outbox WHERE subject = ${communityAccountPermissionsChanged}
      AND envelope->>'entity_id' = ${page.id} AND envelope->'payload'->>'userId' = ${user}
    ORDER BY id
  `);
  expect(events).toHaveLength(3);
  expect(
    events.map(({ payload }) =>
      accountPermissionsChangedPayload.parse(payload),
    ),
  ).toEqual(Array(3).fill({ accountId: page.id, userId: user }));
  expect(events[2]!.version).toBeGreaterThan(events[1]!.version);
});

it('20 lượt tạo đồng thời chỉ tạo một hàng', async () => {
  const user = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 20 }, () => accounts.getOrCreateMine(user)),
  );
  expect(new Set(results.map(({ id }) => id)).size).toBe(1);
  const rows = await db.execute(
    sql`SELECT id FROM accounts WHERE user_id = ${user}`,
  );
  expect(rows).toEqual([{ id: results[0]!.id }]);
});

it('đổi handle giữ tên cũ theo config, cho chủ lấy lại và giữ nguyên mốc khi đổi trùng', async () => {
  const user = randomUUID();
  const other = randomUUID();
  const initial = await accounts.getOrCreateMine(user);
  await accounts.getOrCreateMine(other);
  const update = await accounts.updateMine(
    user,
    { handle: 'first_change' },
    { ...limits, reserveDays: 9 },
  );
  expect(update.handleChangedAt).toBeTruthy();
  const [reservation] = await db.execute<{ reserved_until: string }>(sql`
    SELECT to_char(reserved_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS reserved_until
    FROM handle_reservations WHERE handle = ${initial.handle}
  `);
  expect(
    Date.parse(reservation!.reserved_until) -
      Date.parse(update.handleChangedAt!),
  ).toBe(9 * 86400000);
  expect(
    await accounts.updateMine(user, { handle: update.handle }, limits),
  ).toEqual(update);
  await expect(accounts.byHandle(initial.handle, user)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await expect(
    accounts.updateMine(other, { handle: initial.handle }, limits),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await expect(
    accounts.createPage(pageInput(initial.handle), limits.reserved),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  const reclaimed = await accounts.updateMine(
    user,
    { handle: initial.handle },
    limits,
  );
  expect(reclaimed).toMatchObject({ id: initial.id, handle: initial.handle });
  expect(
    await db.execute(
      sql`SELECT 1 FROM handle_reservations WHERE handle = ${initial.handle}`,
    ),
  ).toEqual([]);
});

it('nhận handle đã hết hạn, từ chối tên dành riêng và tên đang được dùng', async () => {
  const user = randomUUID();
  const other = randomUUID();
  const initial = await accounts.getOrCreateMine(user);
  await accounts.getOrCreateMine(other);
  await expect(
    accounts.updateMine(other, { handle: initial.handle }, limits),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await expect(
    accounts.updateMine(user, { handle: 'admin' }, limits),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await expect(
    accounts.createPage(pageInput('admin'), limits.reserved),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await accounts.updateMine(user, { handle: 'second_change' }, limits);
  await db.execute(
    sql`UPDATE handle_reservations SET reserved_until = clock_timestamp() - interval '1 second' WHERE handle = ${initial.handle}`,
  );
  expect(
    await accounts.updateMine(other, { handle: initial.handle }, limits),
  ).toMatchObject({ handle: initial.handle });
  expect(
    await db.execute(
      sql`SELECT 1 FROM handle_reservations WHERE handle = ${initial.handle}`,
    ),
  ).toEqual([]);
});

it('giữ tên cũ khi yêu cầu đổi tên và nhận tên đến đồng thời', async () => {
  const user = randomUUID();
  const other = randomUUID();
  const initial = await accounts.getOrCreateMine(user);
  await accounts.getOrCreateMine(other);
  const [renamed, claim] = await Promise.allSettled([
    accounts.updateMine(user, { handle: 'concurrent_change' }, limits),
    accounts.updateMine(other, { handle: initial.handle }, limits),
  ]);
  expect(renamed.status).toBe('fulfilled');
  expect(claim).toMatchObject({
    status: 'rejected',
    reason: { code: 'p1.conflict' },
  });
});

it('tra cứu chỉ hiện tài khoản đang hoạt động và DTO công khai', async () => {
  const initial = await accounts.getOrCreateMine(randomUUID());
  const found = await accounts.byHandle(initial.handle, randomUUID());
  expect(Object.keys(found).sort()).toEqual([
    'bio',
    'displayName',
    'handle',
    'id',
    'schoolId',
    'type',
  ]);
  await db.execute(
    sql`UPDATE accounts SET status = 'deactivated' WHERE id = ${initial.id}`,
  );
  await expect(
    accounts.byHandle(initial.handle, randomUUID()),
  ).rejects.toMatchObject({
    code: 'p1.not_found',
  });
});

it('chỉ nhận nhóm trường cho school_id, giữ trường tự khai tách khỏi thành viên', async () => {
  const { school, classGroup } = await createGroups();
  const user = randomUUID();
  const account = await accounts.getOrCreateMine(user);
  await expect(
    db.execute(
      sql`UPDATE accounts SET school_id = ${classGroup} WHERE id = ${account.id}`,
    ),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
  for (const schoolId of [classGroup, randomUUID()]) {
    await expect(
      accounts.updateMine(user, { schoolId }, limits),
    ).rejects.toMatchObject({ code: 'p1.invalid_request' });
    await expect(
      accounts.createPage(
        pageInput('invalid_school', { schoolId }),
        limits.reserved,
      ),
    ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  }
  expect(
    await accounts.updateMine(user, { schoolId: school }, limits),
  ).toMatchObject({ schoolId: school });
  expect(
    await db.execute(sql`SELECT 1 FROM memberships WHERE user_id = ${user}`),
  ).toEqual([]);
  expect(
    await accounts.updateMine(user, { schoolId: null }, limits),
  ).toMatchObject({ schoolId: null });
});

it('trigger từ chối người quản lý tài khoản cá nhân và chỉ mục từ chối chủ thứ hai', async () => {
  const account = await accounts.getOrCreateMine(randomUUID());
  await expect(
    db.execute(sql`
    INSERT INTO account_managers (account_id, user_id, role) VALUES (${account.id}, ${randomUUID()}, 'editor')
  `),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
  const input = pageInput('one_owner');
  const page = await accounts.createPage(input, limits.reserved);
  await expect(
    db.execute(sql`
    INSERT INTO account_managers (account_id, user_id, role) VALUES (${page.id}, ${randomUUID()}, 'owner')
  `),
  ).rejects.toMatchObject({ cause: { code: '23505' } });
});

it('tạo trang cùng chủ trang, chỉ nhận groupId tồn tại', async () => {
  const { school, classGroup } = await createGroups();
  const input = pageInput('class_page', {
    schoolId: school,
    groupId: classGroup,
  });
  await expect(
    accounts.createPage({ ...input, groupId: randomUUID() }, limits.reserved),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  const page = await accounts.createPage(input, limits.reserved);
  expect(page).toMatchObject({ handle: input.handle, schoolId: school });
  expect(await accounts.listManagers(input.ownerUserId, page.id)).toEqual({
    items: [
      { userId: input.ownerUserId, role: 'owner', addedAt: expect.any(String) },
    ],
  });
  expect(
    await db.execute(sql`SELECT group_id FROM accounts WHERE id = ${page.id}`),
  ).toEqual([{ group_id: classGroup }]);
});

it('đổi đúng vai trò chủ cũ và chủ mới trong một giao dịch', async () => {
  const input = pageInput('transfer_page');
  const page = await accounts.createPage(input, limits.reserved);
  const successor = randomUUID();
  await accounts.addManager(
    input.ownerUserId,
    page.id,
    successor,
    'editor',
    limits.maxManagers,
  );
  await accounts.transferOwnership(input.ownerUserId, page.id, successor);
  const { items } = await accounts.listManagers(successor, page.id);
  expect(items.map(({ userId, role }) => ({ userId, role }))).toEqual([
    { userId: input.ownerUserId, role: 'admin' },
    { userId: successor, role: 'owner' },
  ]);
});

it('chuyển quyền đồng thời với gỡ người kế nhiệm vẫn giữ đúng một chủ trang', async () => {
  const input = pageInput('competing_transfer');
  const page = await accounts.createPage(input, limits.reserved);
  const successor = randomUUID();
  await accounts.addManager(
    input.ownerUserId,
    page.id,
    successor,
    'editor',
    limits.maxManagers,
  );
  const [transfer, remove] = await Promise.allSettled([
    accounts.transferOwnership(input.ownerUserId, page.id, successor),
    accounts.removeManager(input.ownerUserId, page.id, successor),
  ]);
  expect([transfer.status, remove.status].sort()).toEqual([
    'fulfilled',
    'rejected',
  ]);
  const { items } = await accounts.listManagers(input.ownerUserId, page.id);
  expect(
    items.filter(({ role }) => role === 'owner').map(({ userId }) => userId),
  ).toEqual([transfer.status === 'fulfilled' ? successor : input.ownerUserId]);
});

it('đếm cả chủ, từ chối trùng và giới hạn số người quản lý khi thêm đồng thời', async () => {
  const input = pageInput('manager_limit');
  const page = await accounts.createPage(input, limits.reserved);
  await expect(
    accounts.addManager(
      input.ownerUserId,
      page.id,
      input.ownerUserId,
      'editor',
      5,
    ),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  const results = await Promise.allSettled([
    accounts.addManager(input.ownerUserId, page.id, randomUUID(), 'admin', 2),
    accounts.addManager(input.ownerUserId, page.id, randomUUID(), 'editor', 2),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  expect(results.find((result) => result.status === 'rejected')).toMatchObject({
    reason: { code: 'p1.conflict' },
  });
  expect(
    (await accounts.listManagers(input.ownerUserId, page.id)).items,
  ).toHaveLength(2);
});
