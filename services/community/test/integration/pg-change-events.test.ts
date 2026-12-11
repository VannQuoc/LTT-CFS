import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  audienceChangedPayload,
  audienceKeys,
  communityAudienceChanged,
  communityPermissionsChanged,
  communityRoutes,
  permissionResult,
  permissionsChangedPayload,
  toPermissionString,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createLogger,
  createServiceApp,
  decodeOutboxEvent,
} from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { beforeAll, expect, it } from 'vitest';
import { registerAudienceRoutes } from '../../src/modules/audience/http/routes.js';
import { PgAudience } from '../../src/modules/audience/infrastructure/pg-audience.js';
import { effectivePermissions } from '../../src/modules/permissions/application/permissions.js';
import { registerPermissionRoutes } from '../../src/modules/permissions/http/routes.js';
import { PgPermissionSnapshots } from '../../src/modules/permissions/infrastructure/pg-permissions.js';

let db: ServiceDatabase;
const revisions = new Map<string, number>();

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
    ]) {
      const migration = await readFile(
        new URL(`../../src/db/migrations/${name}`, import.meta.url),
        'utf8',
      );
      await db.transaction(async (tx) => {
        await tx.execute(sql.raw(migration));
      });
    }
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 180_000);

async function drain() {
  const rows = await db.execute<{
    event_id: string;
    subject: string;
    envelope: unknown;
    trace: unknown;
  }>(sql`
    WITH removed AS (DELETE FROM outbox RETURNING *)
    SELECT event_id, subject, envelope, trace FROM removed ORDER BY id
  `);
  return rows.map(({ event_id, subject, envelope, trace }) => {
    const event = decodeOutboxEvent(subject, envelope, trace);
    expect(event.trace).toEqual({});
    const { entity_id, version, payload } = event.envelope;
    expect(event.envelope.event_id).toBe(event_id);
    const key = `${subject}:${entity_id}`;
    expect(version).toBe((revisions.get(key) ?? 0) + 1);
    revisions.set(key, version);

    if (subject === communityPermissionsChanged) {
      const decoded = permissionsChangedPayload.parse(payload);
      expect(entity_id).toBe(decoded.groupId);
      return decoded;
    }
    expect(subject).toBe(communityAudienceChanged);
    const decoded = audienceChangedPayload.parse(payload);
    expect(entity_id).toBe(decoded.userId);
    return decoded;
  });
}

async function change(
  statement: Parameters<ServiceDatabase['execute']>[0],
  ...events: Awaited<ReturnType<typeof drain>>
) {
  await db.execute(statement);
  const actual = await drain();
  expect(actual).toHaveLength(events.length);
  expect(actual).toEqual(expect.arrayContaining(events));
}

async function group(
  type: 'school' | 'club' | 'grade' | 'class',
  schoolId?: string,
  parentId = schoolId,
) {
  const [created] = await db.execute<{ id: string; school_id: string }>(sql`
    INSERT INTO groups (school_id, parent_id, type, name)
    VALUES (${schoolId ?? null}, ${parentId ?? null}, ${type}, 'Nhóm')
    RETURNING id, school_id
  `);
  const { id: groupId, school_id: school } = created!;
  return {
    groupId,
    schoolId: school,
    permission: (userIds: string[] = []) => ({
      groupId,
      schoolId: school,
      userIds,
    }),
  };
}

async function account() {
  const id = randomUUID();
  await db.execute(sql`
    INSERT INTO accounts (id, type, user_id, handle, display_name)
    VALUES (${id}, 'personal', ${randomUUID()}, ${id.replaceAll('-', '').slice(0, 29)}, 'Tài khoản')
  `);
  return id;
}

it('chỉ đổi quyền và khoá người xem khi thông tin thành viên liên quan thay đổi', async () => {
  const g = await group('school');
  const userId = randomUUID();
  const user = { userId };
  const permission = g.permission([userId]);
  await change(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${g.groupId}, ${userId})`,
    permission,
    user,
  );
  await change(
    sql`UPDATE memberships SET joined_at = now() WHERE group_id = ${g.groupId}`,
  );
  await change(
    sql`UPDATE memberships SET timeout_until = now() + interval '1 hour' WHERE group_id = ${g.groupId}`,
    permission,
  );
  await change(
    sql`UPDATE memberships SET status = 'banned' WHERE group_id = ${g.groupId}`,
    permission,
    user,
  );
  await change(
    sql`UPDATE memberships SET status = 'banned' WHERE group_id = ${g.groupId}`,
  );
  await change(
    sql`DELETE FROM memberships WHERE group_id = ${g.groupId}`,
    permission,
    user,
  );
});

it('gom các nhóm và người dùng theo câu lệnh, chia 600 lượt gán role thành 500 và 100', async () => {
  const a = await group('school');
  const b = await group('club', a.schoolId);
  const roleId = randomUUID();
  const userId = randomUUID();
  await change(
    sql`
    INSERT INTO memberships (group_id, user_id)
    VALUES (${a.groupId}, ${userId}), (${b.groupId}, ${userId})
  `,
    a.permission([userId]),
    b.permission([userId]),
    { userId },
  );
  await change(
    sql`
    INSERT INTO roles (id, group_id, name, position)
    VALUES (${roleId}, ${a.groupId}, 'Một', 1), (gen_random_uuid(), ${b.groupId}, 'Hai', 1)
  `,
    a.permission(),
    b.permission(),
  );
  const ids = Array.from({ length: 600 }, () => randomUUID()).sort();
  await change(
    sql`
    INSERT INTO memberships (group_id, user_id)
    SELECT ${a.groupId}, id::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) AS data(id)
  `,
    a.permission(ids.slice(0, 500)),
    a.permission(ids.slice(500)),
    ...ids.map((id) => ({ userId: id })),
  );
  await change(
    sql`
    INSERT INTO member_roles (group_id, user_id, role_id)
    SELECT group_id, user_id, ${roleId}
    FROM memberships WHERE group_id = ${a.groupId} AND user_id <> ${userId}
  `,
    a.permission(ids.slice(0, 500)),
    a.permission(ids.slice(500)),
  );
});

it('phân biệt vai trò, không gian, ghi đè thành viên và thay đổi nhóm', async () => {
  const school = await group('school');
  const left = await group('grade', school.schoolId);
  const right = await group('grade', school.schoolId);
  const g = await group('class', school.schoolId, left.groupId);
  const user = randomUUID();
  const role = randomUUID();
  const otherRole = randomUUID();
  const space = randomUUID();
  const everyone = randomUUID();
  const whole = g.permission();
  const one = g.permission([user]);
  await change(
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${g.groupId}, ${user})`,
    one,
    { userId: user },
  );
  await change(
    sql`
    INSERT INTO roles (id, group_id, name, position, is_everyone) VALUES
    (${role}, ${g.groupId}, 'Một', 1, false),
    (${otherRole}, ${g.groupId}, 'Hai', 2, false),
    (${everyone}, ${g.groupId}, 'Mọi người', 0, true)
  `,
    whole,
  );
  await change(
    sql`UPDATE roles SET name = 'Đổi tên', color = 5 WHERE id = ${role}`,
  );
  await change(sql`UPDATE roles SET permissions = 3 WHERE id = ${role}`, whole);
  await change(sql`UPDATE roles SET position = 3 WHERE id = ${role}`, whole);

  await change(
    sql`INSERT INTO member_roles VALUES (${g.groupId}, ${user}, ${role})`,
    one,
  );
  await change(
    sql`UPDATE member_roles SET role_id = ${otherRole} WHERE role_id = ${role}`,
    one,
  );
  await change(sql`DELETE FROM member_roles WHERE role_id = ${otherRole}`, one);
  await change(
    sql`INSERT INTO member_roles VALUES (${g.groupId}, ${user}, ${role})`,
    one,
  );

  await change(
    sql`INSERT INTO spaces (id, group_id, kind, name) VALUES (${space}, ${g.groupId}, 'public', 'Công khai')`,
    whole,
  );
  await change(sql`UPDATE spaces SET name = 'Không gian' WHERE id = ${space}`);
  await change(
    sql`INSERT INTO space_overwrites (space_id, target_type, target_id, allow) VALUES (${space}, 'member', ${user}, 1)`,
    one,
  );
  await change(
    sql`UPDATE space_overwrites SET allow = 3 WHERE target_id = ${user}`,
    one,
  );
  await change(
    sql`DELETE FROM space_overwrites WHERE target_id = ${user}`,
    one,
  );
  await change(
    sql`
    INSERT INTO space_overwrites (space_id, target_type, target_id, allow) VALUES
      (${space}, 'role', ${everyone}, 1), (${space}, 'role', ${role}, 1),
      (${space}, 'member', ${user}, 1)
  `,
    whole,
  );
  await change(
    sql`UPDATE space_overwrites SET allow = 1 WHERE space_id = ${space}`,
  );
  await change(
    sql`UPDATE space_overwrites SET allow = 3 WHERE target_id = ${everyone}`,
    whole,
  );
  await change(
    sql`DELETE FROM space_overwrites WHERE target_id = ${everyone}`,
    whole,
  );
  await change(sql`DELETE FROM roles WHERE id = ${role}`, whole);
  await change(sql`DELETE FROM spaces WHERE id = ${space}`, whole);

  await change(sql`UPDATE groups SET name = 'Tên mới' WHERE id = ${g.groupId}`);
  await change(
    sql`UPDATE groups SET owner_user_id = ${user} WHERE id = ${g.groupId}`,
    whole,
  );
  await change(
    sql`UPDATE groups SET status = 'archived' WHERE id = ${g.groupId}`,
    whole,
  );
  await change(
    sql`UPDATE groups SET parent_id = ${right.groupId} WHERE id = ${g.groupId}`,
    whole,
  );
});

it('khi xoá nhóm chỉ ghi sự kiện toàn nhóm và giữ phiên bản cuối qua xoá dây chuyền', async () => {
  const school = await group('school');
  const g = await group('club', school.schoolId);
  const empty = await group('club', school.schoolId);
  const user = randomUUID();
  const role = randomUUID();
  const space = randomUUID();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`INSERT INTO memberships (group_id, user_id) VALUES (${g.groupId}, ${user})`,
    );
    await tx.execute(
      sql`INSERT INTO roles (id, group_id, name, position) VALUES (${role}, ${g.groupId}, 'Vai trò', 1)`,
    );
    await tx.execute(
      sql`INSERT INTO member_roles VALUES (${g.groupId}, ${user}, ${role})`,
    );
    await tx.execute(
      sql`INSERT INTO spaces (id, group_id, kind, name) VALUES (${space}, ${g.groupId}, 'public', 'Công khai')`,
    );
    await tx.execute(
      sql`INSERT INTO space_overwrites VALUES (${space}, 'member', ${user}, 1, 0), (${space}, 'role', ${role}, 1, 0)`,
    );
  });
  expect(await drain()).toHaveLength(6);
  await change(
    sql`DELETE FROM groups WHERE id IN (${g.groupId}, ${empty.groupId})`,
    g.permission(),
    empty.permission(),
  );
  expect(
    await db.execute(
      sql`SELECT * FROM group_permission_versions WHERE group_id IN (${g.groupId}, ${empty.groupId})`,
    ),
  ).toEqual([]);
  expect(
    await db.execute(sql`SELECT * FROM group_permission_deletions`),
  ).toEqual([]);
});

it('đổi tập khoá khi duyệt theo dõi, gỡ lượt đang hoạt động và chặn hoặc bỏ chặn', async () => {
  const a = await account();
  const b = await account();
  const userId = randomUUID();
  const peerId = randomUUID();
  await change(sql`
    INSERT INTO follows (follower_user_id, account_id, status)
    VALUES (${userId}, ${a}, 'pending'), (${userId}, ${b}, 'pending')
  `);
  await change(
    sql`
    UPDATE follows SET status = 'active', approved_at = now() WHERE follower_user_id = ${userId}
  `,
    { userId },
  );
  await change(
    sql`UPDATE follows SET approved_at = now() WHERE follower_user_id = ${userId}`,
  );
  await change(sql`DELETE FROM follows WHERE follower_user_id = ${userId}`, {
    userId,
  });
  await change(
    sql`
    INSERT INTO follows (follower_user_id, account_id, status, approved_at)
    VALUES (${userId}, ${a}, 'active', now())
  `,
    { userId },
  );
  await change(sql`
    INSERT INTO follows (follower_user_id, account_id, status)
    VALUES (${userId}, ${b}, 'pending')
  `);
  await change(sql`DELETE FROM follows WHERE account_id = ${b}`);
  await change(
    sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${userId}, ${peerId})`,
    { userId },
    { userId: peerId },
  );
  await change(
    sql`DELETE FROM blocks WHERE blocker_user_id = ${userId}`,
    { userId },
    { userId: peerId },
  );
});

it('tính tập khoá theo quyền của trường, nhóm và không gian, kèm chặn hai chiều', async () => {
  const school = await group('school');
  const club = await group('club', school.schoolId);
  const actor = randomUUID();
  const peer = randomUUID();
  const member = randomUUID();
  const space = randomUUID();
  await db.execute(sql`
    INSERT INTO roles (group_id, name, position, permissions, is_everyone)
    VALUES (${school.groupId}, 'Trường', 0, 1, true), (${club.groupId}, 'Nhóm', 0, 1, true)
  `);
  await db.execute(sql`
    INSERT INTO memberships (group_id, user_id) VALUES
      (${school.groupId}, ${actor}), (${school.groupId}, ${member}), (${club.groupId}, ${member})
  `);
  await db.execute(sql`INSERT INTO spaces (id, group_id, kind, name)
    VALUES (${space}, ${club.groupId}, 'public', 'Không gian')`);
  const store = new PgAudience(db);
  expect(await store.loadDetails(actor)).toMatchObject({
    keys: expect.arrayContaining([
      'public',
      'school:' + school.schoolId,
      `group:${club.groupId}:public`,
    ]),
    spaces: [],
  });
  const before = await store.loadDetails(member);
  expect(before.keys).toContain(`group:${club.groupId}:members`);
  expect(before.spaces).toEqual([space]);
  await db.execute(sql`INSERT INTO space_overwrites (space_id, target_type, target_id, allow, deny)
    VALUES (${space}, 'member', ${member}, 0, 1)`);
  expect((await store.loadDetails(member)).spaces).toEqual([]);
  await db.execute(
    sql`INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (${actor}, ${peer})`,
  );
  expect((await store.loadDetails(actor)).blockedUserIds).toEqual([peer]);
  expect((await store.loadDetails(peer)).blockedUserIds).toEqual([actor]);
  await db.execute(
    sql`DELETE FROM memberships WHERE user_id = ${member} AND group_id = ${club.groupId}`,
  );
  const after = await store.loadDetails(member);
  expect(after.keys).not.toContain(`group:${club.groupId}:members`);
  expect(after.revision).toBeGreaterThan(before.revision);
  await drain();
});

it('cấp phiên bản duy nhất khi ghi đồng thời và hoàn tác cùng giao dịch', async () => {
  const g = await group('school');
  const first = randomUUID();
  const second = randomUUID();
  const third = randomUUID();
  const insert = (user: string) =>
    sql`INSERT INTO memberships (group_id, user_id) VALUES (${g.groupId}, ${user})`;
  await Promise.all([db.execute(insert(first)), db.execute(insert(second))]);
  expect(await drain()).toEqual(
    expect.arrayContaining([
      g.permission([first]),
      g.permission([second]),
      { userId: first },
      { userId: second },
    ]),
  );
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(insert(third));
      throw new Error('Hoàn tác');
    }),
  ).rejects.toThrow('Hoàn tác');
  expect(await drain()).toEqual([]);
  await change(insert(third), g.permission([third]), { userId: third });
});

it('trả khoá người xem và quyền của cùng snapshot qua tuyến nội bộ', async () => {
  const school = await group('school');
  const club = await group('club', school.schoolId);
  const banned = await group('club', school.schoolId);
  const otherSchool = await group('school');
  const userId = randomUUID();
  const outsider = randomUUID();
  const followed = await account();
  const pending = await account();
  const spaceId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      INSERT INTO memberships (group_id, user_id, status) VALUES
      (${school.groupId}, ${userId}, 'active'),
      (${club.groupId}, ${userId}, 'active'),
      (${banned.groupId}, ${userId}, 'banned'),
      (${otherSchool.groupId}, ${userId}, 'banned')
    `);
    await tx.execute(sql`
      INSERT INTO follows (follower_user_id, account_id, status, approved_at)
      VALUES (${userId}, ${followed}, 'active', now()), (${userId}, ${pending}, 'pending', NULL)
    `);
    await tx.execute(sql`
      INSERT INTO roles (group_id, name, position, permissions, is_everyone)
      VALUES (${club.groupId}, 'Mọi người', 0, 1, true)
    `);
    await tx.execute(
      sql`INSERT INTO spaces (id, group_id, kind, name) VALUES (${spaceId}, ${club.groupId}, 'public', 'Công khai')`,
    );
  });
  expect(await drain()).toHaveLength(8);
  const snapshots = new PgPermissionSnapshots(db);
  const verifyService = async () => 'content';
  const app = await createServiceApp(
    {
      routes(server) {
        registerAudienceRoutes(server, new PgAudience(db), verifyService);
        registerPermissionRoutes(server, snapshots, verifyService);
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    createLogger('silent'),
  );
  const get = (url: string) =>
    app.server.inject({
      url,
      headers: { 'x-service-token': 'test' },
    });
  try {
    const reply = await get(
      `${communityRoutes.audienceKeys.path}?userId=${userId}`,
    );
    expect(reply.statusCode).toBe(200);
    expect(audienceKeys.parse(reply.json())).toEqual({
      keys: [
        `followers:${followed}`,
        `group:${club.groupId}:members`,
        `group:${club.groupId}:public`,
        'public',
        `school:${school.schoolId}`,
      ],
    });
    const path = communityRoutes.permissionCheck.path;
    for (const [actor, g, member] of [
      [userId, club.groupId, true],
      [userId, banned.groupId, false],
      [outsider, club.groupId, false],
    ] as const) {
      const space = g === club.groupId ? spaceId : undefined;
      const expected = await effectivePermissions(snapshots, actor, g, space);
      const response = await get(
        `${path}?userId=${actor}&groupId=${g}${space ? `&spaceId=${space}` : ''}`,
      );
      expect(response.statusCode).toBe(200);
      expect(permissionResult.parse(response.json())).toEqual({
        permissions: toPermissionString(expected!),
        member,
      });
    }
    for (const url of [
      `${path}?userId=${userId}&groupId=019aeabc-0000-7000-8000-000000000001`,
      `${path}?userId=${userId}&groupId=${club.groupId}&spaceId=${randomUUID()}`,
      `${path}?userId=${userId}&groupId=${banned.groupId}&spaceId=${spaceId}`,
    ]) {
      expect((await get(url)).statusCode).toBe(404);
    }
  } finally {
    await app.close();
  }
});
