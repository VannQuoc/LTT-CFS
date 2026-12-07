import {
  hasPermission,
  permissionBit,
  permissionFlags,
  permissionSets,
} from '@ltt/contracts';
import { describe, expect, it } from 'vitest';
import {
  canGrant,
  canManageRole,
  computePermissions,
  highestPosition,
} from '../src/modules/permissions/domain/permissions.js';
import type {
  GroupSnapshot,
  SpaceOverwrites,
} from '../src/modules/permissions/domain/permissions.js';

const { ADMINISTRATOR, MANAGE_ROLES, VIEW_SPACE } = permissionBit;
const now = new Date('2026-12-04T12:00:00Z');
const future = new Date('2026-12-04T13:00:00Z');
const past = new Date('2026-12-04T11:00:00Z');
const userId = 'member';
const role = (permissions: bigint) => ({
  id: 'role',
  position: 1,
  permissions,
});
const active = { status: 'active', timeoutUntil: null, roles: [] } as const;
function group(overrides: Partial<GroupSnapshot> = {}): GroupSnapshot {
  return {
    type: 'class',
    ownerUserId: null,
    everyone: 0n,
    member: { ...active, roles: [] },
    ...overrides,
  };
}
function run(
  group: GroupSnapshot,
  space?: SpaceOverwrites,
  ancestors: GroupSnapshot[] = [],
) {
  return computePermissions({
    userId,
    group,
    ancestors,
    now,
    ...(space && { space }),
  });
}

const interaction = new Set<string>([
  'POST',
  'COMMENT',
  'REACT',
  'ATTACH_MEDIA',
  'POST_ANONYMOUS',
  'MENTION_EVERYONE',
  'CREATE_POLL',
]);
const schoolOnly = new Set<string>([
  'MODERATE_REPORTS',
  'SANCTION_USERS',
  'VIEW_ANONYMOUS_AUTHOR',
  'GRANT_BADGES',
  'POST_OFFICIAL_NEWS',
  'MANAGE_CAMPUS_DATA',
  'MODERATE_PLACES',
  'MANAGE_CHILD_GROUPS',
  'MANAGE_SCHOOL_SETTINGS',
]);
const inheritable = new Set<string>([
  'PIN_POSTS',
  'MANAGE_POSTS',
  'MANAGE_COMMENTS',
  'KICK_MEMBERS',
  'BAN_MEMBERS',
  'TIMEOUT_MEMBERS',
]);

describe.each(permissionFlags)('%s', (flag) => {
  const bit = permissionBit[flag];

  it('áp dụng quyền @everyone và giới hạn cờ cấp trường', () => {
    expect(hasPermission(run(group({ everyone: bit })), flag)).toBe(
      !schoolOnly.has(flag),
    );
    expect(
      hasPermission(run(group({ type: 'school', everyone: bit })), flag),
    ).toBe(true);
  });

  it('chỉ gộp quyền từ vai trò đã gán', () => {
    for (const type of ['class', 'school'] as const) {
      const assigned = { ...active, roles: [role(bit)] };
      expect(hasPermission(run(group({ type, member: assigned })), flag)).toBe(
        type === 'school' || !schoolOnly.has(flag),
      );
      expect(hasPermission(run(group({ type })), flag)).toBe(false);
    }
  });

  it('chặn cả chủ nhóm nếu chưa tham gia hoặc đang bị cấm', () => {
    const members: GroupSnapshot['member'][] = [
      null,
      { ...active, roles: [role(ADMINISTRATOR)], status: 'banned' },
    ];
    for (const member of members) {
      expect(
        run(
          group({ everyone: permissionSets.all, ownerUserId: userId, member }),
        ),
      ).toBe(0n);
    }
  });

  it('bỏ qua ghi đè cho chủ nhóm và quản trị viên', () => {
    const space = {
      everyone: { allow: 0n, deny: permissionSets.all },
      roles: [],
    };
    for (const type of ['class', 'school'] as const) {
      const expected = type === 'school' || !schoolOnly.has(flag);
      const admin = { ...active, roles: [role(ADMINISTRATOR)] };
      expect(
        hasPermission(run(group({ type, member: admin }), space), flag),
      ).toBe(expected);
      expect(
        hasPermission(run(group({ type, ownerUserId: userId }), space), flag),
      ).toBe(expected);
    }
  });

  it('áp dụng ghi đè @everyone, vai trò rồi thành viên', () => {
    const view = flag === 'VIEW_SPACE' ? 0n : VIEW_SPACE;
    const subject = group({
      type: 'school',
      everyone: view | (flag === 'ADMINISTRATOR' ? 0n : bit),
      member: {
        ...active,
        roles: [role(0n), { id: 'other-role', position: 2, permissions: 0n }],
      },
    });
    // Kiểm tra ADMINISTRATOR như một cờ ghi đè mà không bật đặc quyền ở quyền cơ sở.
    const allowed =
      flag === 'ADMINISTRATOR' ? { allow: bit, deny: 0n } : undefined;
    const deny = { allow: 0n, deny: bit };
    const allow = { allow: bit, deny: 0n };
    expect(
      hasPermission(
        run(subject, { ...(allowed && { everyone: allowed }), roles: [] }),
        flag,
      ),
    ).toBe(true);
    expect(
      hasPermission(run(subject, { everyone: deny, roles: [] }), flag),
    ).toBe(false);
    const roles = [
      { roleId: 'role', ...allow },
      { roleId: 'other-role', ...deny },
    ];
    expect(hasPermission(run(subject, { everyone: deny, roles }), flag)).toBe(
      true,
    );
    expect(
      hasPermission(
        run(subject, { everyone: deny, roles, member: deny }),
        flag,
      ),
    ).toBe(false);
    expect(
      hasPermission(
        run(subject, { roles: [{ roleId: 'role', ...deny }], member: allow }),
        flag,
      ),
    ).toBe(true);
    expect(
      hasPermission(
        run(subject, {
          everyone: deny,
          roles: [{ roleId: 'absent', ...allow }],
        }),
        flag,
      ),
    ).toBe(false);
  });

  it('yêu cầu VIEW_SPACE trong không gian và giữ quyền khi tra cấp nhóm', () => {
    const everyone = flag === 'ADMINISTRATOR' ? 0n : bit;
    const subject = group({ type: 'school', everyone });
    const space = {
      roles: [],
      member: { allow: flag === 'ADMINISTRATOR' ? bit : 0n, deny: VIEW_SPACE },
    };
    expect(run(subject, space)).toBe(0n);
    expect(
      hasPermission(run(group({ type: 'school', everyone: bit })), flag),
    ).toBe(true);
  });

  it('gỡ quyền tương tác khi hết quyền tạm thời, kể cả với chủ nhóm và quản trị viên', () => {
    for (const [ownerUserId, roles, everyone] of [
      [null, [], bit],
      [null, [role(ADMINISTRATOR)], 0n],
      [userId, [], 0n],
    ] as const) {
      const subject = (timeoutUntil: Date) =>
        group({
          type: 'school',
          everyone,
          ownerUserId,
          member: { ...active, timeoutUntil, roles: [...roles] },
        });
      expect(hasPermission(run(subject(future)), flag)).toBe(
        !interaction.has(flag),
      );
      expect(hasPermission(run(subject(now)), flag)).toBe(true);
      expect(hasPermission(run(subject(past)), flag)).toBe(true);
    }
    const timed = group({
      type: 'school',
      member: { ...active, timeoutUntil: future, roles: [] },
    });
    expect(
      hasPermission(
        run(timed, {
          roles: [],
          member: { allow: VIEW_SPACE | bit, deny: 0n },
        }),
        flag,
      ),
    ).toBe(!interaction.has(flag));
  });

  it('chỉ kế thừa quyền quản lý từ tổ tiên', () => {
    const school = group({
      type: 'school',
      member: {
        ...active,
        timeoutUntil: future,
        roles: [role(permissionSets.all)],
      },
    });
    const hiddenClass = group({ everyone: bit, member: null });
    const space = { roles: [] };
    expect(run(hiddenClass, space, [school])).toBe(permissionSets.inheritable);
    expect(hasPermission(run(hiddenClass, space, [school]), flag)).toBe(
      inheritable.has(flag),
    );
    const club = group({ type: 'club', member: null });
    expect(
      hasPermission(
        run(club, space, [group({ type: 'school', ownerUserId: userId })]),
        flag,
      ),
    ).toBe(inheritable.has(flag));
    const grade = group({ type: 'grade', everyone: bit });
    expect(hasPermission(run(hiddenClass, space, [grade]), flag)).toBe(
      inheritable.has(flag),
    );
    const banned = group({
      type: 'school',
      ownerUserId: userId,
      everyone: permissionSets.all,
      member: { ...active, status: 'banned', roles: [] },
    });
    expect(run(hiddenClass, space, [banned])).toBe(0n);
    expect(
      run(
        group({ member: { ...active, status: 'banned', roles: [] } }),
        space,
        [school],
      ),
    ).toBe(permissionSets.inheritable);
  });

  it('kiểm tra cấp bậc và tập con khi quản lý và cấp quyền', () => {
    const owner = { isOwner: true, actorHighest: 0, actorPermissions: 0n };
    const actor = { isOwner: false, actorHighest: 2, actorPermissions: bit };
    const elevated = flag === 'MANAGE_ROLES' || flag === 'ADMINISTRATOR';
    expect(highestPosition([])).toBe(0);
    expect(
      highestPosition([{ position: 1 }, { position: 3 }, { position: 2 }]),
    ).toBe(3);
    expect(canManageRole(actor, 0)).toBe(flag === 'ADMINISTRATOR');
    expect(canManageRole({ ...actor, actorHighest: 0 }, 0)).toBe(false);
    expect(canManageRole(actor, 1)).toBe(elevated);
    expect(canManageRole(actor, 2)).toBe(false);
    expect(canManageRole(actor, 3)).toBe(false);
    expect(canManageRole(owner, 0)).toBe(true);
    expect(canManageRole(owner, 3)).toBe(true);
    expect(canGrant(actor, 0n)).toBe(true);
    expect(canGrant(actor, bit)).toBe(true);
    expect(canGrant(actor, permissionSets.all)).toBe(flag === 'ADMINISTRATOR');
    expect(canGrant(owner, bit)).toBe(true);
    expect(canGrant({ ...actor, actorPermissions: MANAGE_ROLES }, bit)).toBe(
      flag === 'MANAGE_ROLES',
    );
  });
});
