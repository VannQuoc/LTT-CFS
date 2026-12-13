import { randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  hasPermission,
  communityRoutes,
  newGroup,
  permissionBit,
  settingsRegistry,
  toPermissionString,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { registerManagementRoutes } from '../../src/modules/management/http/routes.js';
import { beforeAll, expect, it } from 'vitest';
import { Accounts } from '../../src/modules/accounts/application/accounts.js';
import { generateHandle } from '../../src/modules/accounts/domain/handles.js';
import { PgAccounts } from '../../src/modules/accounts/infrastructure/pg-accounts.js';
import { Groups } from '../../src/modules/groups/application/groups.js';
import { PgGroups } from '../../src/modules/groups/infrastructure/pg-groups.js';
import { Management } from '../../src/modules/management/application/management.js';
import { PgManagement } from '../../src/modules/management/infrastructure/pg-management.js';
import { managementPolicy } from '../../src/modules/management/infrastructure/policy.js';
import { effectivePermissions } from '../../src/modules/permissions/application/permissions.js';
import { PgPermissionSnapshots } from '../../src/modules/permissions/infrastructure/pg-permissions.js';
import { TestGroupSettings } from '../group-settings.js';

let db: ServiceDatabase;
let management: Management;
let accounts: Accounts;
const forbidden = { code: 'p1.forbidden' };
const conflict = { code: 'p1.conflict' };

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
    for (const file of [
      '0000_groups_permissions.sql',
      '0001_accounts.sql',
      '0010_profile_social_links.sql',
      '0012_profile_media.sql',
      '0013_group_discovery.sql',
      '0002_groups_joining.sql',
      '0003_moderation_tags_badges.sql',
      '0007_moderation_commands.sql',
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${file}`, import.meta.url),
        'utf8',
      );
      await db.transaction((tx) => tx.execute(sql.raw(migration)));
    }
    management = new Management(
      new PgManagement(db),
      {
        get: (key) =>
          key === 'community.tag.maxPerMember'
            ? 1
            : settingsRegistry[key].default,
      },
      managementPolicy,
    );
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

async function setup(requireApproval = false) {
  const settings = new TestGroupSettings();
  settings.features['group.join.schoolOnly'] = false;
  settings.features['group.join.requireApproval'] = requireApproval;
  const groups = new Groups(new PgGroups(db), settings, async () => true);
  const owner = randomUUID();
  const school = await groups.createSchool(owner, {
    name: 'Trường thử',
    ownerUserId: owner,
  });
  const group = await groups.createGroup(
    owner,
    newGroup.parse({ type: 'class', parentId: school.id, name: 'Lớp thử' }),
  );
  return { groups, owner, school: school.id, id: group.id };
}

async function roleAt(actor: string, id: string, position: number) {
  const role = (await management.roles(actor, id)).items.find(
    (item) => item.position === position,
  );
  if (!role) throw new Error('Thiếu role thử nghiệm.');
  return role;
}

async function allows(
  user: string,
  group: string,
  permission: Parameters<typeof hasPermission>[1],
  space?: string,
) {
  return hasPermission(
    (await effectivePermissions(
      new PgPermissionSnapshots(db),
      user,
      group,
      space,
    )) ?? 0n,
    permission,
  );
}

async function auditActions(actor: string, group: string) {
  return (await management.auditLog(actor, group, { limit: 100 })).items
    .map((entry) => entry.action)
    .sort();
}

it('chèn role tại thứ bậc người tạo, đổi thứ tự, xoá role và dọn ghi đè', async () => {
  const { groups, owner, id } = await setup();
  const monitor = randomUUID();
  const pupil = randomUUID();
  await groups.join(monitor, id);
  await groups.join(pupil, id);
  const base = await roleAt(owner, id, 1);
  const manager = await roleAt(owner, id, 2);
  await management.updateRole(owner, id, manager.id, {
    permissions: toPermissionString(
      BigInt(manager.permissions) | permissionBit.MANAGE_ROLES,
    ),
  });
  await management.memberRole(owner, id, monitor, manager.id, true);
  await management.memberRole(owner, id, pupil, base.id, true);
  const created = await management.createRole(monitor, id, {
    name: 'Role thử bí mật',
  });
  expect(created.position).toBe(2);
  expect((await roleAt(owner, id, 3)).id).toBe(manager.id);
  const space = await management.createSpace(
    owner,
    id,
    'Không gian thử bí mật',
  );
  await management.overwrite(monitor, id, space.id, 'role', base.id, {
    allow: '0',
    deny: toPermissionString(permissionBit.POST),
  });
  expect(await allows(pupil, id, 'POST', space.id)).toBe(false);
  await management.overwrite(monitor, id, space.id, 'role', base.id);
  expect(await allows(pupil, id, 'POST', space.id)).toBe(true);
  await management.overwrite(monitor, id, space.id, 'role', base.id, {
    allow: '0',
    deny: toPermissionString(permissionBit.POST),
  });
  await management.reorderRoles(monitor, id, [created.id, base.id, manager.id]);
  expect((await roleAt(owner, id, 1)).id).toBe(created.id);
  await management.deleteRole(owner, id, base.id);
  expect(
    (await management.roles(owner, id)).items.map((role) => role.position),
  ).toEqual([0, 1, 2]);
  expect((await management.overwrites(owner, id, space.id)).items).toEqual([]);
  expect(await allows(pupil, id, 'POST', space.id)).toBe(true);
  expect(
    (await management.members(owner, id, {})).items.find(
      (member) => member.userId === pupil,
    )?.roles,
  ).toEqual([]);
  await management.memberRole(owner, id, monitor, manager.id, false);
  const moved = await management.updateSpace(owner, id, space.id, {
    name: 'Tên thử mới',
    position: 0,
  });
  expect(moved.position).toBe(0);
  await management.deleteSpace(owner, id, space.id);
  await expect(
    management.deleteSpace(
      owner,
      id,
      (await groups.spaces(owner, id)).items[0]!.id,
    ),
  ).rejects.toMatchObject(conflict);

  const audit = await management.auditLog(owner, id, { limit: 100 });
  expect(audit.items.map((entry) => entry.action).sort()).toEqual(
    [
      'role.update',
      'member.role.add',
      'member.role.add',
      'role.create',
      'space.create',
      'overwrite.set',
      'overwrite.delete',
      'overwrite.set',
      'role.reorder',
      'role.delete',
      'member.role.remove',
      'space.update',
      'space.delete',
    ].sort(),
  );
  for (const entry of audit.items)
    for (const value of Object.values(entry.details))
      expect(
        typeof value === 'number' ||
          /^\d+$|^[\da-f-]{36}$/iu.test(String(value)),
      ).toBe(true);
  const first = await management.auditLog(owner, id, { limit: 2 });
  expect(first.nextCursor).toBe(first.items[1]?.id);
  expect(
    (await management.auditLog(owner, id, { cursor: first.nextCursor! })).items,
  ).toEqual(audit.items.slice(2));
  await expect(management.auditLog(pupil, id, {})).rejects.toMatchObject(
    forbidden,
  );
});

it('giới hạn tag, che timeout, dọn role và tag sau khi cấm, cho tham gia lại sau khi gỡ cấm', async () => {
  const { groups, owner, id } = await setup();
  const pupil = randomUUID();
  const outsider = randomUUID();
  await groups.join(pupil, id);
  const self = await management.createTag(owner, id, {
    name: 'Tự chọn',
    selfAssignable: true,
  });
  const staff = await management.createTag(owner, id, { name: 'Cán sự' });
  await management.updateTag(owner, id, staff.id, { name: 'Đội tuyển' });
  await expect(
    management.memberTag(pupil, id, pupil, staff.id, true),
  ).rejects.toMatchObject(forbidden);
  await management.memberTag(pupil, id, pupil, self.id, true);
  await expect(
    management.memberTag(owner, id, pupil, staff.id, true),
  ).rejects.toMatchObject(conflict);
  await management.memberTag(pupil, id, pupil, self.id, false);
  await management.memberTag(owner, id, pupil, staff.id, true);
  await management.memberTag(owner, id, pupil, staff.id, false);
  await management.memberTag(pupil, id, pupil, self.id, true);
  await management.memberRole(
    owner,
    id,
    pupil,
    (await roleAt(owner, id, 1)).id,
    true,
  );
  await expect(
    management.moderate(owner, id, pupil, 'timeout', 40321),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  const commandId = randomUUID();
  await management.moderate(owner, id, pupil, 'timeout', 5, commandId);
  const beforeRetry = (await management.members(owner, id, {})).items.find(
    (item) => item.userId === pupil,
  )?.timeoutUntil;
  await management.moderate(owner, id, pupil, 'timeout', 10, commandId);
  expect(
    (await management.members(owner, id, {})).items.find(
      (item) => item.userId === pupil,
    )?.timeoutUntil,
  ).toEqual(beforeRetry);
  expect(await allows(pupil, id, 'POST')).toBe(false);
  expect(
    (await management.members(owner, id, {})).items.find(
      (item) => item.userId === pupil,
    )?.timeoutUntil,
  ).toEqual(expect.any(String));
  expect(
    (await management.members(pupil, id, {})).items.every(
      (item) => item.timeoutUntil === null,
    ),
  ).toBe(true);
  await expect(management.members(outsider, id, {})).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  const first = await management.members(owner, id, { limit: 1 });
  expect(
    (await management.members(owner, id, { cursor: first.nextCursor! })).items,
  ).toHaveLength(1);
  await management.moderate(owner, id, pupil, 'timeout');
  expect(await allows(pupil, id, 'POST')).toBe(true);
  await management.moderate(owner, id, pupil, 'timeout', 5);
  await management.moderate(owner, id, pupil, 'ban');
  expect(await allows(pupil, id, 'POST')).toBe(false);
  expect((await management.bans(owner, id, {})).items).toEqual([
    { userId: pupil },
  ]);
  const [banned] = await db.execute(sql`SELECT
    timeout_until,
    (SELECT count(*)::int FROM member_roles WHERE group_id = ${id} AND user_id = ${pupil}) AS roles,
    (SELECT count(*)::int FROM member_tags WHERE group_id = ${id} AND user_id = ${pupil}) AS tags
    FROM memberships WHERE group_id = ${id} AND user_id = ${pupil}`);
  expect(banned).toEqual({ timeout_until: null, roles: 0, tags: 0 });
  await expect(groups.join(pupil, id)).rejects.toMatchObject(forbidden);
  await management.moderate(owner, id, pupil, 'unban');
  expect(await groups.join(pupil, id)).toEqual({ status: 'member' });
  await management.moderate(owner, id, pupil, 'kick');
  await management.deleteTag(owner, id, staff.id);
  expect(await auditActions(owner, id)).toEqual(
    [
      'tag.create',
      'tag.create',
      'tag.update',
      'member.tag.add',
      'member.tag.remove',
      'member.role.add',
      'member.timeout.set',
      'member.timeout.clear',
      'member.timeout.set',
      'member.ban',
      'member.unban',
      'member.kick',
      'tag.delete',
    ].sort(),
  );
});

it('tuyến xử phạt nội bộ chỉ nhận Moderation và giữ quyền trên đích', async () => {
  const { owner, id, groups } = await setup();
  const userId = randomUUID();
  await groups.join(userId, id);
  const { server, close } = await createServiceApp(
    {
      routes(api) {
        registerManagementRoutes(api, {
          management,
          async verifyService(token) {
            return token;
          },
          async verifyAccess() {
            return undefined;
          },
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
  const body = {
    operationId: randomUUID(),
    actorId: owner,
    groupId: id,
    userId,
    action: 'timeout',
    minutes: 5,
  };
  const send = (token: string, payload: unknown) =>
    server.inject({
      method: 'POST',
      url: communityRoutes.moderationCommand.path,
      headers: { 'x-service-token': token },
      payload: payload as typeof body,
    });
  try {
    expect((await send('gateway', body)).statusCode).toBe(401);
    expect((await send('moderation', { ...body, minutes: 0 })).statusCode).toBe(
      400,
    );
    expect(
      (await send('moderation', { ...body, actorId: randomUUID() })).statusCode,
    ).toBe(404);
    expect(
      (await send('moderation', { ...body, actorId: userId })).statusCode,
    ).toBe(403);
    expect((await send('moderation', body)).json()).toEqual({ applied: true });
    expect(await allows(userId, id, 'POST')).toBe(false);
    expect((await send('moderation', body)).statusCode).toBe(200);
  } finally {
    await close();
  }
});

it('cấm người chưa tham gia và huỷ đơn đang chờ', async () => {
  const { groups, owner, id } = await setup(true);
  const applicant = randomUUID();
  expect(await groups.join(applicant, id)).toEqual({ status: 'pending' });
  await management.moderate(owner, id, applicant, 'ban');
  expect((await groups.requests(owner, id, {})).items).toEqual([]);
  await expect(groups.join(applicant, id)).rejects.toMatchObject(forbidden);
  await management.moderate(owner, id, applicant, 'unban');
  expect(await groups.join(applicant, id)).toEqual({ status: 'pending' });
});

it('cấp huy hiệu đúng trường, giữ huy hiệu nền tảng và chặn huy hiệu tài khoản cá nhân bằng trigger', async () => {
  const { owner, school, groups } = await setup();
  const other = await setup();
  const leader = randomUUID();
  const invite = await groups.createInvite(owner, school, {});
  await groups.accept(leader, invite.code);
  const grant = await management.createRole(owner, school, {
    name: 'Cấp huy hiệu',
    permissions: toPermissionString(permissionBit.GRANT_BADGES),
  });
  await management.memberRole(owner, school, leader, grant.id, true);
  const club = await groups.createGroup(
    owner,
    newGroup.parse({ type: 'club', parentId: school, name: 'CLB thử' }),
  );
  const foreignClub = await other.groups.createGroup(
    other.owner,
    newGroup.parse({ type: 'club', parentId: other.school, name: 'CLB khác' }),
  );
  const ownPage = await accounts.createPage(
    {
      type: 'group_page',
      handle: 'club.' + randomUUID().slice(0, 8),
      displayName: 'CLB',
      bio: '',
      ownerUserId: owner,
      schoolId: school,
      groupId: club.id,
    },
    [],
  );
  const foreignPage = await accounts.createPage(
    {
      type: 'group_page',
      handle: 'club.' + randomUUID().slice(0, 8),
      displayName: 'CLB khác',
      bio: '',
      ownerUserId: other.owner,
      schoolId: other.school,
      groupId: foreignClub.id,
    },
    [],
  );
  const personal = await accounts.getOrCreateMine(leader);
  const kind = 'official_group_page';
  await expect(
    db.execute(
      sql`INSERT INTO account_badges (account_id, kind, granted_by) VALUES (${personal.id}, ${kind}, ${owner})`,
    ),
  ).rejects.toThrow();
  await expect(
    management.platformBadge(owner, personal.id, kind, true),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.schoolBadge(leader, school, foreignPage.id, kind, true),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.schoolBadge(
      leader,
      school,
      ownPage.id,
      'official_school_page',
      true,
    ),
  ).rejects.toMatchObject(forbidden);
  await management.schoolBadge(leader, school, ownPage.id, kind, true);
  expect((await management.badges(ownPage.id)).items).toEqual([
    { kind, issuer: 'school', grantedAt: expect.any(String) },
  ]);
  await management.schoolBadge(leader, school, ownPage.id, kind, false);
  await management.platformBadge(owner, ownPage.id, kind, true);
  await management.schoolBadge(leader, school, ownPage.id, kind, false);
  expect((await management.badges(ownPage.id)).items[0]?.issuer).toBe(
    'platform',
  );
  await management.platformBadge(owner, ownPage.id, kind, false);
  expect((await management.badges(ownPage.id)).items).toEqual([]);
  expect(await auditActions(owner, school)).toEqual([
    'badge.grant',
    'badge.revoke',
    'member.role.add',
    'role.create',
  ]);
});

it('đổi thứ tự và xoá đồng thời vẫn giữ vị trí role duy nhất và liên tục', async () => {
  const { owner, id } = await setup();
  const roles = (await management.roles(owner, id)).items.filter(
    (role) => !role.isEveryone,
  );
  const extra = await management.createRole(owner, id, {
    name: 'Role đồng thời',
  });
  const results = await Promise.allSettled([
    management.reorderRoles(owner, id, [
      extra.id,
      ...roles.map((role) => role.id),
    ]),
    management.deleteRole(owner, id, extra.id),
  ]);
  expect(results[1]?.status).toBe('fulfilled');
  if (results[0]?.status === 'rejected')
    expect(results[0].reason).toMatchObject({ code: 'p1.not_found' });
  expect(
    (await management.roles(owner, id)).items.map((role) => role.position),
  ).toEqual([0, 1, 2]);
});

it('hoàn tác ghi đè tự nâng quyền và giữ nhóm lưu trữ ở chế độ chỉ đọc', async () => {
  const { groups, owner, id } = await setup();
  const monitor = randomUUID();
  await groups.join(monitor, id);
  const base = await roleAt(owner, id, 1);
  const manager = await management.createRole(owner, id, {
    name: 'Quản lý role',
    permissions: toPermissionString(permissionBit.MANAGE_ROLES),
  });
  await management.memberRole(owner, id, monitor, base.id, true);
  await management.memberRole(owner, id, monitor, manager.id, true);
  const space = await management.createSpace(owner, id, 'Không gian thử');
  const deny = toPermissionString(permissionBit.POST);
  await management.overwrite(owner, id, space.id, 'role', base.id, {
    allow: '0',
    deny,
  });
  const before = await auditActions(owner, id);
  await expect(
    management.overwrite(monitor, id, space.id, 'role', base.id, {
      allow: '0',
      deny: '0',
    }),
  ).rejects.toMatchObject(forbidden);
  expect(await allows(monitor, id, 'POST', space.id)).toBe(false);
  expect(await management.overwrites(owner, id, space.id)).toMatchObject({
    items: [{ targetId: base.id, deny }],
  });
  await db.execute(sql`UPDATE groups SET status = 'archived' WHERE id = ${id}`);
  await expect(
    management.createTag(owner, id, { name: 'Đã lưu trữ' }),
  ).rejects.toMatchObject(conflict);
  expect(await auditActions(owner, id)).toEqual(before);
});
