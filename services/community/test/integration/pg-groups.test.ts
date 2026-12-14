import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  communityRoutes,
  hasPermission,
  newGroup,
  p1Failure,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, beforeEach, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import { capabilities } from '../../src/modules/accounts/domain/account-types.js';
import { generateHandle } from '../../src/modules/accounts/domain/handles.js';
import { PgAccounts } from '../../src/modules/accounts/infrastructure/pg-accounts.js';
import { Groups } from '../../src/modules/groups/application/groups.js';
import { hashInviteCode } from '../../src/modules/groups/infrastructure/invite-code.js';
import { registerGroupRoutes } from '../../src/modules/groups/http/routes.js';
import { PgGroups } from '../../src/modules/groups/infrastructure/pg-groups.js';
import { grantSignupSchool } from '../../src/modules/groups/infrastructure/signup-school-grants.js';
import { myManagementScopes } from '../../src/modules/permissions/infrastructure/pg-permissions.js';
import { PgAudience } from '../../src/modules/audience/infrastructure/pg-audience.js';
import { communitySearch } from '../../src/modules/search/infrastructure/pg-search.js';
import { TestGroupSettings } from '../group-settings.js';

let db: ServiceDatabase;
let groups: Groups;
let accounts: Accounts;
let settings: TestGroupSettings;
let now: Date;

beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    const postgres = await startPostgres();
    cleanup.defer(() => postgres.stop().then(() => undefined));
    db = openPostgres({
      connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
      maxConnections: 10,
      maxWaiting: 64,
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
      '0009_search.sql',
      '0010_profile_social_links.sql',
      '0012_profile_media.sql',
      '0006_user_erasure.sql',
      '0013_group_discovery.sql',
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${name}`, import.meta.url),
        'utf8',
      );
      await db.transaction((tx) => tx.execute(sql.raw(migration)));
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

beforeEach(() => {
  settings = new TestGroupSettings();
  settings.features['group.join.schoolOnly'] = false;
  now = new Date();
  groups = new Groups(
    new PgGroups(db),
    settings,
    async (actor) =>
      capabilities((await accounts.getOrCreateMine(actor)).type).canJoinGroups,
    () => now,
  );
});

async function setup(type: 'class' | 'club' | 'grade' | 'custom' = 'class') {
  const owner = randomUUID();
  const school = await groups.createSchool(owner, {
    name: 'Trường thử',
    ownerUserId: owner,
  });
  const group = await groups.createGroup(
    owner,
    newGroup.parse({ type, parentId: school.id, name: 'Nhóm thử' }),
  );
  return { owner, school: school.id, id: group.id };
}

async function assign(group: string, user: string, position: number) {
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${group}, ${user}) ON CONFLICT DO NOTHING`,
  );
  await db.execute(sql`INSERT INTO member_roles (group_id, user_id, role_id)
    SELECT group_id, ${user}, id FROM roles WHERE group_id = ${group} AND position = ${position}`);
}

it('tìm tài khoản không dấu và chỉ trả nhóm đang có quyền xem', async () => {
  const group = await setup();
  const outsider = randomUUID();
  const account = await accounts.getOrCreateMine(group.owner);
  await db.execute(
    sql`UPDATE accounts SET display_name = 'Đặng Ánh' WHERE id = ${account.id}`,
  );
  let discoverable = true;
  const search = communitySearch(
    db,
    new PgAudience(db),
    async () => discoverable,
    () => 100,
  );
  expect(await search.accounts(outsider, 'dang anh', 1)).toEqual([
    { id: account.id, handle: account.handle, displayName: 'Đặng Ánh' },
  ]);
  expect(await search.accounts(outsider, account.handle, 1)).toEqual([
    expect.objectContaining({ id: account.id }),
  ]);
  discoverable = false;
  expect(await search.accounts(outsider, 'dang anh', 1)).toEqual([]);
  discoverable = true;
  await db.execute(
    sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${outsider}, ${group.owner})`,
  );
  expect(await search.accounts(outsider, 'dang anh', 1)).toEqual([]);
  expect(await search.groups(outsider, 'nhom thu', 10)).toEqual([]);
  expect(await search.groups(group.owner, 'nhom thu', 10)).toEqual([
    { id: group.id, name: 'Nhóm thử', schoolId: group.school },
  ]);
  await db.execute(
    sql`UPDATE groups SET status = 'archived' WHERE id = ${group.id}`,
  );
  expect(await search.groups(group.owner, 'nhom thu', 10)).toEqual([]);
});

async function request(owner: string, id: string, actor: string) {
  expect(await groups.join(actor, id)).toEqual({ status: 'pending' });
  const page = await groups.requests(owner, id, {});
  return page.items.find((item) => item.userId === actor)!.id;
}

it('khám phá nhóm công khai đúng danh sách và dùng quyền duyệt riêng với quyền quản lý', async () => {
  const { owner, school, id } = await setup();
  const outsider = randomUUID();
  const mod = randomUUID();
  const search = communitySearch(
    db,
    new PgAudience(db),
    async () => true,
    () => 100,
  );
  const policy = {
    discoverability: 'discoverable',
    joinPolicy: 'request_approval',
  } as const;
  await assign(school, mod, 2);
  const scopes = await myManagementScopes(db, mod, undefined, 20);
  expect(scopes.schools).toEqual([
    expect.objectContaining({
      id: school,
      flags: expect.arrayContaining(['MODERATE_REPORTS']),
    }),
  ]);
  expect(scopes.schools[0]?.flags).not.toContain('MANAGE_SCHOOL_SETTINGS');
  expect(scopes.groups).toEqual([]);
  await assign(id, mod, 1);
  await expect(groups.changeDiscovery(mod, id, policy)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await groups.changeDiscovery(owner, id, policy);
  const entry = {
    id,
    schoolId: school,
    name: 'Nhóm thử',
    joinPolicy: 'request_approval',
  };
  expect(await search.groups(outsider, 'nhom thu', 10)).toContainEqual(entry);
  expect(await search.discover(outsider, school, 10)).toEqual([]);
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${school}, ${outsider})`,
  );
  expect(await search.discover(outsider, school, 10)).toEqual([entry]);
  const requestId = await request(owner, id, outsider);
  await groups.changeDiscovery(owner, id, {
    ...policy,
    joinPolicy: 'invite_only',
  });
  await expect(
    groups.decide(owner, requestId, 'approved'),
  ).rejects.toMatchObject({ code: 'p1.conflict' });
  await expect(groups.join(outsider, id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  await groups.changeDiscovery(owner, id, {
    discoverability: 'hidden',
    joinPolicy: 'request_approval',
  });
  expect(await search.discover(outsider, school, 10)).toEqual([]);
  await groups.decide(mod, requestId, 'approved');
  expect((await groups.group(outsider, id)).membership?.status).toBe('active');
});

it('cấp thành viên trường đúng một lần và từ chối khi người mời hoặc người nhận không còn hợp lệ', async () => {
  const { owner, school } = await setup();
  const userId = randomUUID();
  const event = (recipient: string, issuerId = owner) => ({
    event_id: randomUUID(),
    entity_id: recipient,
    version: 1,
    payload: { userId: recipient, schoolId: school, issuerId },
  });
  const issued = event(userId);
  await Promise.all([
    grantSignupSchool(db, issued),
    grantSignupSchool(db, issued),
  ]);
  const invalidIssuer = randomUUID();
  const erased = randomUUID();
  await db.execute(
    sql`INSERT INTO erased_signup_users (user_id) VALUES (${erased})`,
  );
  await grantSignupSchool(db, event(randomUUID(), invalidIssuer));
  await grantSignupSchool(db, event(erased));
  expect(
    await db.execute(sql`SELECT user_id FROM memberships
    WHERE group_id = ${school} AND user_id <> ${owner}`),
  ).toEqual([{ user_id: userId }]);
});

const conflict = { code: 'p1.conflict' };
const forbidden = { code: 'p1.forbidden' };
const missing = { code: 'p1.not_found' };

it('tạo trường, ba không gian, năm vai trò và ghi đè thông báo', async () => {
  const actor = randomUUID();
  const school = await groups.createSchool(actor, {
    name: 'Trường chưa có chủ',
    ownerUserId: null,
  });
  expect(school).toMatchObject({
    type: 'school',
    schoolId: school.id,
    parentId: null,
    membership: null,
    permissions: '0',
  });
  expect(
    (await groups.spaces(actor, school.id)).items.map(
      ({ kind, name, position }) => [kind, name, position],
    ),
  ).toEqual([
    ['public', 'Công khai', 0],
    ['members', 'Thành viên', 1],
    ['announcements', 'Thông báo', 2],
  ]);
  expect(
    await db.execute(
      sql`SELECT name FROM roles WHERE group_id = ${school.id} ORDER BY position`,
    ),
  ).toEqual(
    [
      '@everyone',
      'Biên tập tiện ích',
      'Mod',
      'Mod cao cấp',
      'Quản trị trường',
    ].map((name) => ({ name })),
  );
  expect(
    await db.execute(sql`SELECT r.position, o.allow::int, o.deny::int
    FROM space_overwrites o JOIN spaces s ON s.id = o.space_id JOIN roles r ON r.id = o.target_id
    WHERE s.group_id = ${school.id} AND s.kind = 'announcements' ORDER BY r.position`),
  ).toEqual([
    { position: 0, allow: 0, deny: 130 },
    { position: 4, allow: 130, deny: 0 },
  ]);
  await expect(
    groups.group(actor, '019aeabc-0000-7000-8000-000000000001'),
  ).rejects.toMatchObject(missing);
});

it('giới hạn đăng thông báo, kế thừa quyền Mod, tạo nhóm theo quyền tại trường và kiểm tra nhóm cha', async () => {
  const { id, school } = await setup();
  const ordinary = randomUUID();
  const committee = randomUUID();
  const mod = randomUUID();
  const admin = randomUUID();
  settings.features['group.join.requireApproval'] = false;
  await groups.join(ordinary, id);
  await assign(id, committee, 1);
  await assign(school, mod, 2);
  await assign(school, admin, 4);
  async function bits(actor: string, kind: string) {
    const { items } = await groups.spaces(actor, id);
    return BigInt(items.find((item) => item.kind === kind)!.permissions);
  }
  expect(hasPermission(await bits(ordinary, 'members'), 'POST')).toBe(true);
  expect(hasPermission(await bits(ordinary, 'announcements'), 'POST')).toBe(
    false,
  );
  expect(hasPermission(await bits(committee, 'announcements'), 'POST')).toBe(
    true,
  );
  expect(hasPermission(await bits(mod, 'members'), 'MANAGE_POSTS')).toBe(true);
  expect(hasPermission(await bits(mod, 'members'), 'VIEW_SPACE')).toBe(false);
  expect(await groups.group(mod, id)).toMatchObject({
    membership: null,
    permissions: '0',
  });
  const desired = newGroup.parse({
    type: 'class',
    name: 'Lớp thử',
    parentId: school,
    academicYear: '2026-2027',
    ownerUserId: ordinary,
  });
  await expect(groups.createGroup(mod, desired)).rejects.toMatchObject(
    forbidden,
  );
  const child = await groups.createGroup(admin, desired);
  expect(child).toMatchObject({
    parentId: school,
    membership: null,
    permissions: '0',
    academicYear: '2026-2027',
  });
  expect((await groups.group(ordinary, child.id)).membership?.status).toBe(
    'active',
  );
  await expect(
    groups.createGroup(admin, { ...desired, parentId: id }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await db.execute(sql`UPDATE groups SET status = 'archived' WHERE id = ${id}`);
  await expect(
    groups.createGroup(admin, { ...desired, parentId: id }),
  ).rejects.toMatchObject(conflict);
});

it('kiểm tra schoolOnly, tham gia trực tiếp idempotent và trường luôn cần duyệt', async () => {
  const { id, school, owner } = await setup('custom');
  const actor = randomUUID();
  settings.features['group.join.requireApproval'] = false;
  settings.features['group.join.schoolOnly'] = true;
  await accounts.getOrCreateMine(actor);
  await accounts.updateMine(
    actor,
    { schoolId: school },
    {
      reserved: [],
      reserveDays: 30,
      displayNameMaxLength: 64,
      bioMaxLength: 300,
      maxManagers: 20,
    },
  );
  await expect(groups.join(actor, id)).rejects.toMatchObject(forbidden);
  expect(settings.lastContext).toEqual({
    school,
    group: id,
    groupKind: 'independent',
  });
  const moderator = randomUUID();
  await assign(school, moderator, 2);
  const schoolRequest = await request(moderator, school, actor);
  await groups.decide(moderator, schoolRequest, 'approved');
  const invited = randomUUID();
  const schoolInvite = await groups.createInvite(moderator, school, {
    maxUses: 1,
  });
  expect(await groups.accept(invited, schoolInvite.code)).toEqual({
    status: 'member',
  });
  expect(await groups.group(owner, school)).toMatchObject({
    membership: { status: 'active' },
  });
  const results = await Promise.all(
    Array.from({ length: 20 }, () => groups.join(actor, id)),
  );
  expect(results).toEqual(
    Array.from({ length: 20 }, () => ({ status: 'member' })),
  );
  expect(
    await db.execute(
      sql`SELECT user_id FROM memberships WHERE group_id = ${id} AND user_id = ${actor}`,
    ),
  ).toHaveLength(1);
  await db.execute(
    sql`UPDATE memberships SET status = 'banned' WHERE group_id = ${id} AND user_id = ${actor}`,
  );
  await expect(groups.join(actor, id)).rejects.toMatchObject(forbidden);
  await expect(groups.leave(actor, id)).rejects.toMatchObject(forbidden);
  await db.execute(sql`UPDATE groups SET status = 'archived' WHERE id = ${id}`);
  await expect(groups.join(randomUUID(), id)).rejects.toMatchObject(conflict);
});

it('phân trang đơn chờ, huỷ đơn của mình, và tính thời gian chờ từ lần từ chối thứ ba', async () => {
  const { id, owner } = await setup();
  const actor = randomUUID();
  const another = randomUUID();
  const ordinary = randomUUID();
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${id}, ${ordinary})`,
  );
  await expect(groups.requests(actor, id, {})).rejects.toMatchObject(missing);
  await expect(groups.requests(ordinary, id, {})).rejects.toMatchObject(
    forbidden,
  );
  const pending = await Promise.all(
    Array.from({ length: 5 }, () => groups.join(actor, id)),
  );
  expect(pending).toEqual(
    Array.from({ length: 5 }, () => ({ status: 'pending' })),
  );
  const secondId = await request(owner, id, another);
  const first = await groups.requests(owner, id, { limit: 1 });
  expect(first.items).toHaveLength(1);
  expect(first.nextCursor).toBe(first.items[0]!.id);
  const second = await groups.requests(owner, id, {
    limit: 1,
    cursor: first.nextCursor!,
  });
  expect(second).toMatchObject({ items: [{ id: secondId }], nextCursor: null });
  await groups.cancel(another, id);
  await expect(groups.cancel(another, id)).rejects.toMatchObject(missing);
  await expect(
    groups.decide(owner, secondId, 'approved'),
  ).rejects.toMatchObject(conflict);
  for (let attempt = 0; attempt < 3; attempt++) {
    const pendingId = await request(owner, id, actor);
    await groups.decide(owner, pendingId, 'rejected');
  }
  now = new Date('2026-12-04T12:00:00Z');
  await db.execute(
    sql`UPDATE join_requests SET decided_at = '2026-11-27T12:00:00.001Z' WHERE group_id = ${id} AND user_id = ${actor}`,
  );
  await expect(groups.join(actor, id)).rejects.toMatchObject(conflict);
  now = new Date('2026-12-04T12:00:00.001Z');
  expect(await groups.join(actor, id)).toEqual({ status: 'pending' });
});

it('tuần tự hóa duyệt với rời nhóm và hai lượt duyệt, từ chối duyệt thành viên bị cấm', async () => {
  const { id, owner } = await setup();
  const actor = randomUUID();
  const req = await request(owner, id, actor);
  const approval = await Promise.allSettled([
    groups.decide(owner, req, 'approved'),
    groups.decide(owner, req, 'approved'),
  ]);
  expect(
    approval.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  expect(approval.find((result) => result.status === 'rejected')).toMatchObject(
    { reason: conflict },
  );
  expect(
    await db.execute(
      sql`SELECT user_id FROM memberships WHERE group_id = ${id} AND user_id = ${actor}`,
    ),
  ).toHaveLength(1);
  const leaving = randomUUID();
  const req2 = await request(owner, id, leaving);
  const [, left] = await Promise.allSettled([
    groups.decide(owner, req2, 'approved'),
    groups.leave(leaving, id),
  ]).then(([approved, left]) => {
    expect(approved!.status).toBe('fulfilled');
    return [approved, left];
  });
  const rows = await db.execute(
    sql`SELECT user_id FROM memberships WHERE group_id = ${id} AND user_id = ${leaving}`,
  );
  expect(rows).toHaveLength(left?.status === 'fulfilled' ? 0 : 1);
  if (left?.status === 'rejected') expect(left.reason).toMatchObject(missing);
  const banned = randomUUID();
  const req3 = await request(owner, id, banned);
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id, status) VALUES (${id}, ${banned}, 'banned')`,
  );
  await expect(groups.decide(owner, req3, 'approved')).rejects.toMatchObject(
    conflict,
  );
});

it('mã mời chỉ lưu hash, giới hạn lượt dùng đồng thời và huỷ đơn đang chờ', async () => {
  const { id, owner } = await setup();
  const invite = await groups.createInvite(owner, id, { maxUses: 5 });
  expect(await groups.invites(owner, id)).toEqual({
    items: [
      {
        id: invite.id,
        createdBy: owner,
        uses: 0,
        maxUses: 5,
        expiresAt: invite.expiresAt,
      },
    ],
  });
  expect(
    await db.execute(
      sql`SELECT code_hash FROM invites WHERE id = ${invite.id}`,
    ),
  ).toEqual([{ code_hash: hashInviteCode(invite.code) }]);
  const users = Array.from({ length: 20 }, () => randomUUID());
  for (const user of users) await groups.join(user, id);
  const replies = await Promise.allSettled(
    users.map((actor) => groups.accept(actor, invite.code)),
  );
  expect(replies.filter(({ status }) => status === 'fulfilled')).toHaveLength(
    5,
  );
  for (const result of replies)
    if (result.status === 'rejected')
      expect(result.reason).toMatchObject(missing);
  expect(
    await db.execute(sql`SELECT uses FROM invites WHERE id = ${invite.id}`),
  ).toEqual([{ uses: 5 }]);
  expect(
    await db.execute(
      sql`SELECT user_id FROM memberships WHERE group_id = ${id} AND user_id <> ${owner}`,
    ),
  ).toHaveLength(5);
  expect((await groups.requests(owner, id, {})).items).toHaveLength(15);
  expect(await groups.invites(owner, id)).toEqual({ items: [] });
});

it('HTTP trả nội dung chung cho mọi mã không dùng được và chuẩn hoá chữ hoa', async () => {
  const { id, owner } = await setup();
  const other = await setup();
  const [expired, revoked, used, archived, valid] = await Promise.all([
    groups.createInvite(owner, id, {}),
    groups.createInvite(owner, id, {}),
    groups.createInvite(owner, id, { maxUses: 1 }),
    groups.createInvite(other.owner, other.id, {}),
    groups.createInvite(owner, id, {}),
  ]);
  await db.execute(
    sql`UPDATE invites SET expires_at = clock_timestamp() WHERE id = ${expired.id}`,
  );
  await expect(groups.revoke(owner, id, archived.id)).rejects.toMatchObject(
    missing,
  );
  await groups.revoke(owner, id, revoked.id);
  await groups.accept(randomUUID(), used.code);
  await db.execute(
    sql`UPDATE groups SET status = 'archived' WHERE id = ${other.id}`,
  );
  const actor = randomUUID();
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerGroupRoutes(server, {
          groups,
          verifyService: async () => 'gateway',
          verifyAccess: async (token) => ({
            userId: token === 'owner' ? owner : actor,
          }),
        }),
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  function accept(code: string) {
    const { method, path } = communityRoutes.acceptInvite;
    return app.server.inject({
      method,
      url: path.replace(':code', code),
      headers: { authorization: 'Bearer test' },
    });
  }
  try {
    const created = await app.server.inject({
      method: communityRoutes.createInvite.method,
      url: communityRoutes.createInvite.path.replace(':id', id),
      headers: { authorization: 'Bearer owner' },
      payload: { maxUses: 1 },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      code: expect.stringMatching(/^[a-km-np-z2-9]{12}$/u),
      maxUses: 1,
    });
    for (const code of [
      expired.code,
      revoked.code,
      used.code,
      archived.code,
      'a'.repeat(12),
      'bad',
      'a'.repeat(65),
    ]) {
      const response = await accept(code);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual(p1Failure('p1.not_found'));
    }
    settings.features['group.join.schoolOnly'] = true;
    expect((await accept(valid.code)).json()).toEqual(
      p1Failure('p1.not_found'),
    );
    await db.execute(
      sql`INSERT INTO memberships (group_id, user_id, status) VALUES (${id}, ${actor}, 'banned')`,
    );
    settings.features['group.join.schoolOnly'] = false;
    expect((await accept(valid.code)).json()).toEqual(
      p1Failure('p1.not_found'),
    );
    await db.execute(
      sql`DELETE FROM memberships WHERE group_id = ${id} AND user_id = ${actor}`,
    );
    expect((await accept(valid.code.toUpperCase())).json()).toEqual({
      status: 'member',
    });
    expect((await accept(valid.code)).json()).toEqual({ status: 'member' });
    expect(
      await db.execute(sql`SELECT uses FROM invites WHERE id = ${valid.id}`),
    ).toEqual([{ uses: 1 }]);
  } finally {
    await app.close();
  }
});

it('chỉ chủ nhóm chuyển được quyền, kiểm tra timeout và cho chủ cũ rời sau khi chuyển', async () => {
  const { id, owner } = await setup();
  const next = randomUUID();
  await expect(groups.leave(owner, id)).rejects.toMatchObject(conflict);
  await expect(groups.transfer(owner, id, next)).rejects.toMatchObject(
    conflict,
  );
  await expect(groups.transfer(next, id, owner)).rejects.toMatchObject(missing);
  await assign(id, next, 1);
  await expect(groups.transfer(next, id, owner)).rejects.toMatchObject(
    forbidden,
  );
  await db.execute(
    sql`UPDATE memberships SET timeout_until = clock_timestamp() + interval '1 hour' WHERE group_id = ${id} AND user_id = ${next}`,
  );
  await expect(groups.transfer(owner, id, next)).rejects.toMatchObject(
    conflict,
  );
  await db.execute(
    sql`UPDATE memberships SET timeout_until = NULL, status = 'banned' WHERE group_id = ${id} AND user_id = ${next}`,
  );
  await expect(groups.transfer(owner, id, next)).rejects.toMatchObject(
    conflict,
  );
  await db.execute(
    sql`UPDATE memberships SET status = 'active' WHERE group_id = ${id} AND user_id = ${next}`,
  );
  await groups.transfer(owner, id, next);
  await groups.leave(owner, id);
  expect((await groups.group(owner, id)).membership).toBeNull();
  await expect(groups.leave(next, id)).rejects.toMatchObject(conflict);
});

it('tạo lời mời cần đúng quyền và cho người tạo hoặc người quản lý thu hồi', async () => {
  const { id, owner } = await setup('club');
  const creator = randomUUID();
  const ordinary = randomUUID();
  const outsider = randomUUID();
  await assign(id, creator, 1);
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${id}, ${ordinary})`,
  );
  await expect(groups.createInvite(ordinary, id, {})).rejects.toMatchObject(
    forbidden,
  );
  await expect(groups.invites(outsider, id)).rejects.toMatchObject(missing);
  const first = await groups.createInvite(creator, id, {});
  await expect(groups.revoke(ordinary, id, first.id)).rejects.toMatchObject(
    forbidden,
  );
  await db.execute(
    sql`DELETE FROM member_roles WHERE group_id = ${id} AND user_id = ${creator}`,
  );
  await groups.revoke(creator, id, first.id);
  const next = await groups.createInvite(owner, id, {});
  await db.execute(
    sql`UPDATE invites SET created_by = ${creator} WHERE id = ${next.id}`,
  );
  await groups.revoke(owner, id, next.id);
  expect(await groups.invites(owner, id)).toEqual({ items: [] });
});

it('duyệt đơn của người đã là thành viên chỉ cập nhật trạng thái đơn', async () => {
  const { id, owner } = await setup();
  const actor = randomUUID();
  const req = await request(owner, id, actor);
  await assign(id, actor, 1);
  await groups.decide(owner, req, 'approved');
  expect(
    await db.execute(
      sql`SELECT status, decided_by FROM join_requests WHERE id = ${req}`,
    ),
  ).toEqual([{ status: 'approved', decided_by: owner }]);
  expect((await groups.group(actor, id)).membership?.roles).toHaveLength(1);
});
