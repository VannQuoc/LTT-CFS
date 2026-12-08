import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  accountPermissionsChangedPayload,
  communityAccountPermissionsChanged,
  newPageAccount,
  settingsRegistry,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import type { PageInput } from '../../src/modules/accounts/application/accounts.js';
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
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${name}`, import.meta.url),
        'utf8',
      );
      await db.transaction(async (tx) => {
        await tx.execute(sql.raw(migration));
      });
    }
    accounts = new Accounts(new PgAccounts(db), () =>
      generateHandle(randomBytes),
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
