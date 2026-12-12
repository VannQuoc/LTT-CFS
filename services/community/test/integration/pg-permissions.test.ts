import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { communityRoutes, permissionBit } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { effectivePermissions } from '../../src/modules/permissions/application/permissions.js';
import { PgPermissionSnapshots } from '../../src/modules/permissions/infrastructure/pg-permissions.js';
import type { GroupSnapshot } from '../../src/modules/permissions/domain/permissions.js';
import { registerMembershipRoutes } from '../../src/modules/groups/http/memberships.js';

const {
  VIEW_SPACE,
  POST,
  MANAGE_POSTS,
  ADMINISTRATOR,
  MANAGE_SCHOOL_SETTINGS,
} = permissionBit;
const now = new Date('2026-12-04T12:00:00Z');
let db: ServiceDatabase;
let snapshots: PgPermissionSnapshots;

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
    const migration = await readFile(
      new URL(
        '../../src/db/migrations/0000_groups_permissions.sql',
        import.meta.url,
      ),
      'utf8',
    );
    await db.transaction(async (tx) => {
      await tx.execute(sql.raw(migration));
      const accounts = new URL(
        '../../src/db/migrations/0001_accounts.sql',
        import.meta.url,
      );
      await tx.execute(sql.raw(await readFile(accounts, 'utf8')));
    });
    snapshots = new PgPermissionSnapshots(db);
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

async function createGroup(
  type: GroupSnapshot['type'],
  parentId?: string,
  schoolId?: string,
) {
  const [group] = await db.execute<{ id: string; school_id: string }>(sql`
    INSERT INTO groups (type, parent_id, school_id, name)
    VALUES (${type}, ${parentId ?? null}, ${schoolId ?? null}, ${type}) RETURNING id, school_id
  `);
  return group!;
}

async function createRole(groupId: string, position: number, bits = 0n) {
  const [role] = await db.execute<{ id: string }>(sql`
    INSERT INTO roles (group_id, name, position, is_everyone, permissions)
    VALUES (${groupId}, 'Vai trò', ${position}, ${position === 0}, ${bits.toString()}) RETURNING id
  `);
  return role!.id;
}

async function createSpace(groupId: string, kind = 'announcements') {
  const [space] = await db.execute<{ id: string }>(sql`
    INSERT INTO spaces (group_id, kind, name)
    VALUES (${groupId}, ${kind}, ${kind}) RETURNING id
  `);
  return space!.id;
}

async function join(
  groupId: string,
  status = 'active',
  timeoutUntil: Date | null = null,
) {
  const id = randomUUID();
  await db.execute(sql`
    INSERT INTO memberships (group_id, user_id, status, timeout_until)
    VALUES (${groupId}, ${id}, ${status}, ${timeoutUntil})
  `);
  return id;
}

function assign(groupId: string, userId: string, roleId: string) {
  return db.execute(sql`
    INSERT INTO member_roles (group_id, user_id, role_id) VALUES (${groupId}, ${userId}, ${roleId})
  `);
}

it('liệt kê đúng thành viên theo phiên, dùng quyền hiện hành và lọc nhóm bị cấm', async () => {
  const school = await createGroup('school');
  const club = await createGroup('club', school.id, school.id);
  const banned = await createGroup('club', school.id, school.id);
  const actor = await join(school.id);
  const stranger = randomUUID();
  await createRole(school.id, 0, VIEW_SPACE | POST);
  await createRole(club.id, 0, VIEW_SPACE | POST);
  const role = await createRole(club.id, 1, permissionBit.POST_ANONYMOUS);
  await db.execute(sql`INSERT INTO memberships (group_id, user_id, status)
    VALUES (${club.id}, ${actor}, 'active'), (${banned.id}, ${actor}, 'banned')`);
  await assign(club.id, actor, role);
  const app = await createServiceApp(
    {
      routes(server) {
        registerMembershipRoutes(
          server,
          db,
          {
            verifyService: async (token) =>
              token === 'gateway' ? 'gateway' : undefined,
            verifyAccess: async (token) =>
              token === actor || token === stranger
                ? { userId: token }
                : undefined,
          },
          () => 1,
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
    const get = (token: string, query = '') =>
      app.server.inject({
        method: 'GET',
        url: communityRoutes.myMemberships.path + query,
        headers: {
          'x-service-token': 'gateway',
          ...(token && { authorization: 'Bearer ' + token }),
        },
      });
    expect((await get('')).statusCode).toBe(401);
    expect((await get(stranger, '?userId=' + actor)).statusCode).toBe(400);
    expect((await get(stranger)).json()).toEqual({
      items: [],
      nextCursor: null,
    });
    const first = (await get(actor)).json();
    expect(first).toMatchObject({
      items: [
        {
          id: school.id,
          type: 'school',
          roleNames: [],
          canPost: true,
          canPostAnonymously: false,
        },
      ],
      nextCursor: school.id,
    });
    const next = '?after=' + school.id;
    expect((await get(actor, next)).json()).toMatchObject({
      items: [
        {
          id: club.id,
          type: 'club',
          roleNames: ['Vai trò'],
          canPost: true,
          canPostAnonymously: true,
        },
      ],
      nextCursor: null,
    });
    await db.execute(sql`UPDATE memberships SET timeout_until = now() + interval '1 hour'
      WHERE user_id = ${actor} AND group_id = ${club.id}`);
    expect((await get(actor, next)).json().items[0]).toMatchObject({
      canPost: false,
      canPostAnonymously: false,
    });
    await db.execute(sql`UPDATE roles SET permissions = permissions | ${permissionBit.MANAGE_SCHOOL_SETTINGS.toString()}::bigint
      WHERE group_id = ${school.id} AND is_everyone`);
    await db.execute(sql`UPDATE roles SET permissions = permissions | ${permissionBit.MANAGE_GROUP.toString()}::bigint
      WHERE id = ${role}`);
    const page = randomUUID();
    await db.execute(sql`INSERT INTO accounts (id, type, handle, display_name, group_id)
      VALUES (${page}, 'group_page', ${'page_' + page.slice(0, 8)}, 'Trang thử', ${club.id})`);
    await db.execute(sql`INSERT INTO account_managers (account_id, user_id, role)
      VALUES (${page}, ${actor}, 'owner')`);
    const getManagement = (token: string, query = '') =>
      app.server.inject({
        method: 'GET',
        url: communityRoutes.myManagementScopes.path + query,
        headers: {
          'x-service-token': 'gateway',
          authorization: 'Bearer ' + token,
        },
      });
    expect((await getManagement(stranger, '?userId=' + actor)).statusCode).toBe(
      400,
    );
    expect((await getManagement(stranger)).json()).toEqual({
      accounts: [],
      schools: [],
      groups: [],
      nextCursor: null,
    });
    const own = (await getManagement(actor)).json();
    expect(own.accounts).toMatchObject([{ id: page, role: 'owner' }]);
    const second = (
      await getManagement(actor, '?after=' + own.nextCursor)
    ).json();
    expect(second.schools).toMatchObject([
      {
        id: school.id,
        flags: expect.arrayContaining(['MANAGE_SCHOOL_SETTINGS']),
      },
    ]);
    const third = (
      await getManagement(actor, '?after=' + second.nextCursor)
    ).json();
    expect(third.groups).toMatchObject([
      {
        id: club.id,
        flags: expect.arrayContaining(['MANAGE_GROUP']),
      },
    ]);
    await db.execute(sql`DELETE FROM memberships WHERE user_id = ${actor}`);
    expect((await get(actor)).json()).toEqual({ items: [], nextCursor: null });
  } finally {
    await app.close();
  }
});

function overwrite(
  spaceId: string,
  type: string,
  id: string,
  allow: bigint,
  deny: bigint,
) {
  return db.execute(sql`
    INSERT INTO space_overwrites (space_id, target_type, target_id, allow, deny)
    VALUES (${spaceId}, ${type}, ${id}, ${allow.toString()}, ${deny.toString()})
  `);
}

it('gán school_id, kiểm tra kiểu nhóm cha và cô lập hai trường', async () => {
  const school = await createGroup('school');
  expect(school.school_id).toBe(school.id);
  const club = await createGroup('club', school.id, school.id);
  const grade = await createGroup('grade', school.id, school.id);
  const otherSchool = await createGroup('school');
  await expect(createGroup('class', club.id, school.id)).rejects.toMatchObject({
    cause: { code: '23514' },
  });
  await expect(createGroup('club', grade.id, school.id)).rejects.toMatchObject({
    cause: { code: '23514' },
  });
  await expect(
    createGroup('class', grade.id, otherSchool.id),
  ).rejects.toMatchObject({ cause: { code: '23503' } });
  const child = await createGroup('class', grade.id, school.id);
  await expect(
    db.execute(
      sql`UPDATE groups SET parent_id = ${club.id} WHERE id = ${child.id}`,
    ),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
  await expect(
    db.execute(sql`UPDATE groups SET type = 'club' WHERE id = ${grade.id}`),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
  const self = randomUUID();
  await expect(
    db.execute(sql`
    INSERT INTO groups (id, type, parent_id, school_id, name) VALUES (${self}, 'grade', ${self}, ${school.id}, 'Khối')
  `),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
});

it('kiểm tra vai trò ngầm định, vị trí, không gian mặc định và xung đột ghi đè', async () => {
  const { id } = await createGroup('school');
  const everyone = await createRole(id, 0);
  await expect(createRole(id, 0)).rejects.toMatchObject({
    cause: { code: '23505' },
  });
  const role = await createRole(id, 1);
  await expect(createRole(id, 1)).rejects.toMatchObject({
    cause: { code: '23505' },
  });
  const space = await createSpace(id);
  await expect(createSpace(id)).rejects.toMatchObject({
    cause: { code: '23505' },
  });
  await expect(
    overwrite(space, 'role', everyone, POST, POST),
  ).rejects.toMatchObject({ cause: { code: '23514' } });
  const member = await join(id);
  await expect(assign(id, member, everyone)).rejects.toMatchObject({
    cause: { code: '23514' },
  });
  const otherGroup = await createGroup('school');
  const otherMember = await join(otherGroup.id);
  await expect(assign(otherGroup.id, otherMember, role)).rejects.toMatchObject({
    cause: { code: '23503' },
  });
});

it('xóa vai trò gỡ quyền, ghi đè và liên kết gán vai trò ngay', async () => {
  const { id } = await createGroup('school');
  await createRole(id, 0, VIEW_SPACE);
  const monitor = await createRole(id, 1, POST);
  const user = await join(id);
  await assign(id, user, monitor);
  const space = await createSpace(id);
  await overwrite(space, 'role', monitor, MANAGE_POSTS, 0n);
  expect(await effectivePermissions(snapshots, user, id, space, now)).toBe(
    VIEW_SPACE | POST | MANAGE_POSTS,
  );
  await db.execute(sql`DELETE FROM roles WHERE id = ${monitor}`);
  expect(
    await db.execute(
      sql`SELECT 1 FROM member_roles WHERE role_id = ${monitor}`,
    ),
  ).toEqual([]);
  expect(
    await db.execute(
      sql`SELECT 1 FROM space_overwrites WHERE target_id = ${monitor}`,
    ),
  ).toEqual([]);
  expect(await effectivePermissions(snapshots, user, id, space, now)).toBe(
    VIEW_SPACE,
  );
});

it('rời nhóm chỉ xóa ghi đè thành viên trong các không gian của nhóm đó', async () => {
  const { id } = await createGroup('school');
  const otherGroup = await createGroup('school');
  const user = await join(id);
  const space = await createSpace(id);
  const otherSpace = await createSpace(otherGroup.id);
  await db.execute(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${otherGroup.id}, ${user})`,
  );
  await overwrite(space, 'member', user, POST, 0n);
  await overwrite(otherSpace, 'member', user, POST, 0n);
  await db.execute(
    sql`DELETE FROM memberships WHERE group_id = ${id} AND user_id = ${user}`,
  );
  expect(
    await db.execute(
      sql`SELECT space_id FROM space_overwrites WHERE target_id = ${user}`,
    ),
  ).toEqual([{ space_id: otherSpace }]);
});

it('tính quyền kế thừa, vai trò lớp, ghi đè, timeout và cấm qua PostgreSQL', async () => {
  const school = await createGroup('school');
  const grade = await createGroup('grade', school.id, school.id);
  const { id } = await createGroup('class', grade.id, school.id);
  const announcements = await createSpace(id);
  const members = await createSpace(id, 'members');
  const schoolModRole = await createRole(
    school.id,
    1,
    VIEW_SPACE | MANAGE_POSTS | MANAGE_SCHOOL_SETTINGS,
  );
  const schoolMod = await join(
    school.id,
    'active',
    new Date('2026-12-05T12:00:00Z'),
  );
  await assign(school.id, schoolMod, schoolModRole);

  const everyone = await createRole(id, 0, VIEW_SPACE | POST);
  const monitor = await createRole(id, 1);
  await overwrite(announcements, 'role', everyone, 0n, POST);
  await overwrite(announcements, 'role', monitor, POST, 0n);
  const classMonitor = await join(id);
  const timed = await join(id, 'active', new Date('2026-12-05T12:00:00Z'));
  const banned = await join(id, 'banned');
  await assign(id, classMonitor, monitor);
  await assign(id, timed, monitor);
  await assign(id, banned, monitor);
  const effective = (userId: string, spaceId?: string) =>
    effectivePermissions(snapshots, userId, id, spaceId, now);
  expect(await effective(schoolMod, members)).toBe(MANAGE_POSTS);
  expect(await effective(schoolMod)).toBe(MANAGE_POSTS);
  expect(await effective(classMonitor, announcements)).toBe(VIEW_SPACE | POST);
  expect(await effective(await join(id), announcements)).toBe(VIEW_SPACE);
  expect(await effective(timed, announcements)).toBe(VIEW_SPACE);
  expect(await effective(banned, announcements)).toBe(0n);
  expect(await effective(randomUUID(), announcements)).toBe(0n);

  await overwrite(announcements, 'member', classMonitor, 0n, POST);
  expect(await effective(classMonitor, announcements)).toBe(VIEW_SPACE);
  expect(await effective(classMonitor)).toBe(VIEW_SPACE | POST);
  expect(await effective(classMonitor, members)).toBe(VIEW_SPACE | POST);
  expect(await effective(classMonitor, randomUUID())).toBeUndefined();
  expect(
    await effective(classMonitor, await createSpace(school.id)),
  ).toBeUndefined();
  expect(
    await effectivePermissions(
      snapshots,
      classMonitor,
      randomUUID(),
      undefined,
      now,
    ),
  ).toBeUndefined();
});

it('đọc chính xác bigint từ vai trò, @everyone và ghi đè', async () => {
  const { id } = await createGroup('school');
  // Cờ đã đăng ký nằm dưới 2^53. Dùng thêm bit 62 để thử độ chính xác của đường đọc DB.
  const high = (1n << 62n) | VIEW_SPACE;
  const registered = ADMINISTRATOR | MANAGE_SCHOOL_SETTINGS | VIEW_SPACE;
  const user = await join(id);
  const everyone = await createRole(id, 0, high);
  const role = await createRole(id, 1, registered);
  const space = await createSpace(id);
  await assign(id, user, role);
  await overwrite(space, 'role', everyone, 0n, high);
  await overwrite(space, 'role', role, high, 0n);
  await overwrite(space, 'member', user, high, 0n);
  const snapshot = await snapshots.load(user, id, space);
  expect(snapshot?.group.everyone).toBe(high);
  expect(snapshot?.group.member?.roles).toEqual([
    { id: role, position: 1, permissions: registered },
  ]);
  expect(snapshot?.space).toEqual({
    everyone: { allow: 0n, deny: high },
    roles: [{ roleId: role, allow: high, deny: 0n }],
    member: { allow: high, deny: 0n },
  });
  await db.execute(
    sql`UPDATE roles SET permissions = ${high.toString()} WHERE id = ${role}`,
  );
  expect(
    (await snapshots.load(user, id))?.group.member?.roles[0]?.permissions,
  ).toBe(high);
  expect(await effectivePermissions(snapshots, user, id, undefined, now)).toBe(
    high,
  );
});
