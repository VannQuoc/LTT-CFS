import {
  permissionBit,
  permissionSets,
  settingsRegistry,
  toPermissionString,
} from '@ltt/contracts';
import { expect, it, vi } from 'vitest';
import { Management } from '../src/modules/management/application/management.js';
import type {
  ActorState,
  ManagementSession,
  MemberState,
  Role,
} from '../src/modules/management/application/store.js';
import { managementPolicy } from '../src/modules/management/infrastructure/policy.js';

const owner = 'owner';
const mod = 'mod';
const equal = 'equal';
const lower = 'lower';
const group = 'group';
const forbidden = { code: 'p1.forbidden' };
const conflict = { code: 'p1.conflict' };
const missing = { code: 'p1.not_found' };

function role(id: string, position: number): Role {
  return {
    id,
    name: id,
    position,
    permissions: '0',
    color: null,
    isEveryone: position === 0,
  };
}

function member(position: number): MemberState {
  return {
    status: 'active',
    roles: position ? [{ position }] : [],
    timeoutUntil: null,
  };
}

function fixture(override: Partial<ManagementSession> = {}) {
  const roles = [
    role('everyone', 0),
    role('low', 1),
    role('mod', 2),
    role('senior', 3),
  ];
  const states = new Map<string, MemberState>([
    [owner, member(0)],
    [mod, member(2)],
    [equal, member(2)],
    [lower, member(1)],
  ]);
  const flags = new Map<string, bigint>([
    [owner, permissionSets.all],
    [
      mod,
      permissionBit.MANAGE_ROLES |
        permissionBit.KICK_MEMBERS |
        permissionBit.TIMEOUT_MEMBERS,
    ],
  ]);
  const actor = vi.fn(async (id: string): Promise<ActorState> => ({
    member: states.get(id) ?? null,
    ownerUserId: owner,
    school: true,
    permissions: flags.get(id) ?? 0n,
  }));
  const session = {
    actor,
    target: vi.fn(async (id: string) => states.get(id) ?? null),
    lockGroup: vi.fn<ManagementSession['lockGroup']>(async () => 'active'),
    roles: vi.fn(async () => roles),
    audit: vi.fn<ManagementSession['audit']>(),
    insertRole: vi.fn<ManagementSession['insertRole']>(async (value) => ({
      ...value,
      id: 'new',
      isEveryone: false,
    })),
    updateRole: vi.fn<ManagementSession['updateRole']>(async (id, value) => ({
      ...value,
      id,
      isEveryone: value.position === 0,
    })),
    shiftRoles: vi.fn<ManagementSession['shiftRoles']>(),
    reorderRoles: vi.fn<ManagementSession['reorderRoles']>(),
    deleteRole: vi.fn<ManagementSession['deleteRole']>(),
    hasMemberRole: vi.fn<ManagementSession['hasMemberRole']>(async () => false),
    setMemberRole: vi.fn<ManagementSession['setMemberRole']>(),
    deleteMember: vi.fn<ManagementSession['deleteMember']>(),
    ban: vi.fn<ManagementSession['ban']>(),
    timeout: vi.fn<ManagementSession['timeout']>(),
    overwrites: vi.fn<ManagementSession['overwrites']>(async () => []),
    setOverwrite: vi.fn<ManagementSession['setOverwrite']>(),
    deleteOverwrite: vi.fn<ManagementSession['deleteOverwrite']>(),
    spaces: vi.fn<ManagementSession['spaces']>(async () => []),
    insertSpace: vi.fn<ManagementSession['insertSpace']>(),
    tags: vi.fn<ManagementSession['tags']>(async () => [
      { id: 'self', name: 'Tự chọn', selfAssignable: true },
      { id: 'other', name: 'Khác', selfAssignable: false },
    ]),
    memberTags: vi.fn<ManagementSession['memberTags']>(async () => []),
    setMemberTag: vi.fn<ManagementSession['setMemberTag']>(),
    account: vi.fn<ManagementSession['account']>(async () => ({
      isPage: true,
      schoolId: group,
    })),
    changeBadge: vi.fn<ManagementSession['changeBadge']>(async () => true),
    auditLog: vi.fn<ManagementSession['auditLog']>(async () => []),
  };
  // Kho giả chỉ cài đặt các cổng được gọi trong các ca dưới đây.
  const store = {
    read: async <T>(
      _id: string | null,
      run: (tx: ManagementSession) => Promise<T>,
    ) => run({ ...session, ...override } as ManagementSession),
    transaction: async <T>(
      _id: string | null,
      run: (tx: ManagementSession) => Promise<T>,
    ) => run({ ...session, ...override } as ManagementSession),
  };
  const limits = {
    get: vi.fn(
      (
        key: Parameters<ConstructorParameters<typeof Management>[1]['get']>[0],
      ) => settingsRegistry[key].default,
    ),
  };
  return {
    management: new Management(store, limits, managementPolicy),
    session,
    flags,
    states,
    limits,
  };
}

it('khóa trước khi kiểm quyền, chặn sửa và gán role cao hơn, chặn cấp quyền ngoài tập quyền', async () => {
  const { management, session } = fixture();
  await expect(
    management.updateRole(mod, group, 'senior', { name: 'Mới' }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.memberRole(mod, group, lower, 'senior', true),
  ).rejects.toMatchObject(forbidden);
  const permissions = toPermissionString(permissionBit.BAN_MEMBERS);
  await expect(
    management.updateRole(mod, group, 'low', { permissions }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.createRole(mod, group, { name: 'Tên', permissions }),
  ).rejects.toMatchObject(forbidden);
  expect(session.lockGroup.mock.invocationCallOrder[0]).toBeLessThan(
    session.actor.mock.invocationCallOrder[0]!,
  );
  expect(session.updateRole).not.toHaveBeenCalled();
  expect(session.setMemberRole).not.toHaveBeenCalled();
  expect(session.audit).not.toHaveBeenCalled();
});

it('chèn role của Mod dưới thứ bậc mới của Mod và role của chủ nhóm ở trên cùng', async () => {
  const { management, session, limits } = fixture();
  await expect(
    management.createRole(mod, group, { name: 'Tên' }),
  ).resolves.toMatchObject({ position: 2 });
  expect(session.shiftRoles).toHaveBeenCalledExactlyOnceWith(2, 1);
  await expect(
    management.createRole(owner, group, { name: 'Tên' }),
  ).resolves.toMatchObject({ position: 4 });
  limits.get.mockReturnValue(4);
  await expect(
    management.createRole(owner, group, { name: 'Đầy' }),
  ).rejects.toMatchObject(conflict);
});

it('giữ @everyone tại 0 và kiểm toàn bộ thứ tự trước khi ghi', async () => {
  const { management, session, flags } = fixture();
  await expect(
    management.updateRole(mod, group, 'everyone', { color: 10 }),
  ).rejects.toMatchObject(forbidden);
  flags.set(mod, permissionSets.all);
  await expect(
    management.updateRole(mod, group, 'everyone', { color: 10 }),
  ).resolves.toMatchObject({ color: 10 });
  await expect(
    management.updateRole(owner, group, 'everyone', { name: 'Mới' }),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.deleteRole(owner, group, 'everyone'),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.reorderRoles(mod, group, ['mod', 'low', 'senior']),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.reorderRoles(owner, group, ['low', 'mod']),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.reorderRoles(owner, group, ['low', 'mod', 'ngoài nhóm']),
  ).rejects.toMatchObject(missing);
  await management.reorderRoles(owner, group, ['senior', 'mod', 'low']);
  expect(session.reorderRoles).toHaveBeenCalledExactlyOnceWith([
    'senior',
    'mod',
    'low',
  ]);
});

it('ADMINISTRATOR vẫn theo thứ bậc, chủ nhóm được quản lý người khác và tự bảo vệ khỏi điều tiết', async () => {
  const { management, flags, session } = fixture();
  flags.set(mod, permissionSets.all);
  await expect(
    management.memberRole(mod, group, equal, 'low', true),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.memberRole(mod, group, owner, 'low', true),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.overwrite(mod, group, 'space', 'member', equal, {
      allow: '1',
      deny: '0',
    }),
  ).rejects.toMatchObject(forbidden);
  for (const action of ['kick', 'ban', 'timeout'] as const) {
    await expect(
      management.moderate(mod, group, equal, action, 1),
    ).rejects.toMatchObject(forbidden);
    await expect(
      management.moderate(owner, group, owner, action, 1),
    ).rejects.toMatchObject(conflict);
    await expect(
      management.moderate(mod, group, owner, action, 1),
    ).rejects.toMatchObject(conflict);
  }
  await management.memberRole(owner, group, equal, 'senior', true);
  await management.moderate(owner, group, equal, 'timeout', 10);
  await management.moderate(owner, group, equal, 'kick');
  expect(session.setMemberRole).toHaveBeenCalledWith(equal, 'senior', true);
  expect(session.timeout).toHaveBeenCalledExactlyOnceWith(equal, 10);
  expect(session.deleteMember).toHaveBeenCalledExactlyOnceWith(equal);
});

it('kiểm quyền trong không gian, quyền ghi đè được cấp, và chặn tự nâng quyền', async () => {
  const { management, session, flags, states } = fixture();
  const actorState = (permissions: bigint): ActorState => ({
    member: states.get(mod)!,
    ownerUserId: owner,
    school: false,
    permissions,
  });
  session.actor.mockResolvedValueOnce(actorState(0n));
  await expect(
    management.overwrites(mod, group, 'space'),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.overwrite(mod, group, 'space', 'role', 'low', {
      allow: toPermissionString(permissionBit.BAN_MEMBERS),
      deny: '0',
    }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.overwrite(mod, group, 'space', 'role', 'everyone', {
      allow: '0',
      deny: '0',
    }),
  ).rejects.toMatchObject(forbidden);
  const before = flags.get(mod)!;
  session.actor
    .mockResolvedValueOnce(actorState(before))
    .mockResolvedValueOnce(actorState(before | permissionBit.POST));
  await expect(
    management.overwrite(mod, group, 'space', 'role', 'low', {
      allow: '0',
      deny: '0',
    }),
  ).rejects.toMatchObject(forbidden);
  expect(session.audit).not.toHaveBeenCalled();
  expect(session.actor).toHaveBeenLastCalledWith(mod, 'space');
});

it('áp dụng giới hạn không gian, tag và timeout, phân quyền gán tag và đọc nhật ký', async () => {
  const { management, session, limits } = fixture();
  session.spaces.mockResolvedValue(
    [0, 1, 2].map((position) => ({
      position,
      id: String(position),
      kind: 'public',
      name: 'Không gian',
    })),
  );
  limits.get.mockImplementation((key) =>
    key === 'community.space.maxPerGroup'
      ? 3
      : key === 'community.tag.maxPerGroup'
        ? 2
        : settingsRegistry[key].default,
  );
  await expect(
    management.createSpace(owner, group, 'Đầy'),
  ).rejects.toMatchObject(conflict);
  await expect(management.deleteSpace(owner, group, '0')).rejects.toMatchObject(
    conflict,
  );
  await expect(
    management.createTag(owner, group, { name: 'Đầy' }),
  ).rejects.toMatchObject(conflict);
  await expect(
    management.createTag(lower, group, { name: 'Cấm' }),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.memberTag(lower, group, lower, 'other', true),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.memberTag(lower, group, equal, 'self', true),
  ).rejects.toMatchObject(forbidden);
  await management.memberTag(lower, group, lower, 'self', true);
  expect(session.audit).not.toHaveBeenCalled();
  await management.memberTag(owner, group, lower, 'other', true);
  expect(session.audit).toHaveBeenCalledExactlyOnceWith(
    owner,
    expect.objectContaining({ action: 'member.tag.add', targetId: lower }),
  );
  await expect(
    management.moderate(owner, group, lower, 'timeout', 40321),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await expect(management.auditLog(lower, group, {})).rejects.toMatchObject(
    forbidden,
  );
  await expect(management.auditLog('outside', group, {})).rejects.toMatchObject(
    missing,
  );
});

it('cấp huy hiệu trường cho trang đúng phạm vi và chỉ ghi audit của trường', async () => {
  const { management, session, flags } = fixture();
  flags.set(mod, permissionBit.GRANT_BADGES);
  await expect(
    management.schoolBadge(lower, group, 'page', 'official_group_page', true),
  ).rejects.toMatchObject(forbidden);
  await expect(
    management.schoolBadge(mod, group, 'page', 'official_school_page', true),
  ).rejects.toMatchObject(forbidden);
  session.account.mockResolvedValueOnce({ isPage: true, schoolId: 'other' });
  await expect(
    management.schoolBadge(mod, group, 'page', 'official_group_page', true),
  ).rejects.toMatchObject(forbidden);
  session.account.mockResolvedValueOnce({ isPage: false, schoolId: null });
  await expect(
    management.platformBadge(
      owner,
      'personal',
      'official_confession_page',
      true,
    ),
  ).rejects.toMatchObject(conflict);
  await management.platformBadge(
    owner,
    'page',
    'official_confession_page',
    true,
  );
  expect(session.audit).not.toHaveBeenCalled();
  await management.schoolBadge(mod, group, 'page', 'official_group_page', true);
  expect(session.audit).toHaveBeenCalledExactlyOnceWith(
    mod,
    expect.objectContaining({ action: 'badge.grant', targetId: 'page' }),
  );
});
