import { randomBytes } from 'node:crypto';
import {
  permissionBit,
  permissionSets,
  settingsRegistry,
} from '@ltt/contracts';
import { expect, it, vi } from 'vitest';
import { Groups } from '../src/modules/groups/application/groups.js';
import type {
  Group,
  GroupStore,
  GroupTransaction,
} from '../src/modules/groups/application/group-store.js';
import { compileRolePreset } from '../src/modules/groups/domain/default-roles.js';
import {
  generateInviteCode,
  inviteAlphabet,
} from '../src/modules/groups/domain/invite-code.js';
import { TestGroupSettings } from './group-settings.js';

const defaultRoles = settingsRegistry['community.group.rolePresets'].default;
const id = '019aeabc-0000-7000-8000-000000000001';
const school = '019aeabc-0000-7000-8000-000000000002';
const actor = '9a2b18cf-4264-466a-975f-c3af10851635';
const owner = '9a2b18cf-4264-466a-975f-c3af10851636';
const group: Group = {
  id,
  type: 'custom',
  schoolId: school,
  parentId: school,
  name: 'Nhóm',
  status: 'active',
  ownerUserId: owner,
  academicYear: null,
};

function fixture() {
  const settings = new TestGroupSettings();
  const now = new Date('2026-12-04T00:00:00Z');
  const tx = {
    lockGroup: vi.fn<GroupTransaction['lockGroup']>(async () => group),
    lockSchool: vi.fn<GroupTransaction['lockSchool']>(),
    membership: vi.fn<GroupTransaction['membership']>(async () => null),
    pending: vi.fn<GroupTransaction['pending']>(async () => false),
    addMember: vi.fn<GroupTransaction['addMember']>(async () => true),
    addRequest: vi.fn<GroupTransaction['addRequest']>(),
    rejectedSince: vi.fn<GroupTransaction['rejectedSince']>(async () => 0),
    addInvite: vi.fn<GroupTransaction['addInvite']>(),
    inviteGroup: vi.fn<GroupTransaction['inviteGroup']>(async () => id),
    lockInvite: vi.fn<GroupTransaction['lockInvite']>(async () => ({
      id,
      usable: true,
    })),
    hasPermission: vi.fn<GroupTransaction['hasPermission']>(
      async (user) => user === owner,
    ),
  };
  const store: GroupStore = {
    read: vi.fn(),
    transaction: (run) => run(tx as unknown as GroupTransaction),
  };
  const canJoin = vi.fn(async () => true);
  return {
    app: new Groups(store, settings, canJoin, () => now),
    tx,
    canJoin,
    settings,
  };
}

it('registry có vai trò đúng thứ tự và chỉ gán quyền thuộc registry, quyền trường đặt tại trường', () => {
  for (const [kind, preset] of Object.entries(defaultRoles)) {
    const roles = compileRolePreset(preset, permissionBit);
    expect(roles[0]).toMatchObject({ position: 0, name: '@everyone' });
    roles.forEach((role, index) => {
      expect(role.position).toBe(index);
      expect(role.permissions & ~permissionSets.all).toBe(0n);
      if (kind !== 'school')
        expect(role.permissions & permissionSets.schoolOnly).toBe(0n);
    });
  }
  const schoolAdmin = compileRolePreset(defaultRoles.school, permissionBit)[4]!;
  expect(schoolAdmin.permissions & permissionBit.ADMINISTRATOR).toBe(0n);
  expect(schoolAdmin.permissions & permissionBit.MANAGE_SCHOOL_SETTINGS).toBe(
    permissionBit.MANAGE_SCHOOL_SETTINGS,
  );
});

it('mã mời dùng đủ bảng chữ cái, bỏ byte ngoài ngưỡng chia đều rồi lấy bù', () => {
  const random = vi
    .fn<(size: number) => Uint8Array>()
    .mockReturnValueOnce(
      Uint8Array.from([255, 224, 0, 31, 32, 63, 64, 95, 96, 127, 128, 223]),
    )
    .mockReturnValueOnce(Uint8Array.from([1, 2]));
  expect(generateInviteCode(random)).toBe('a9a9a9a9a9bc');
  expect(random.mock.calls).toEqual([[12], [2]]);
  for (let offset = 0; offset < inviteAlphabet.length; offset++) {
    expect(
      generateInviteCode((size) => new Uint8Array(size).fill(offset)),
    ).toBe(inviteAlphabet[offset]!.repeat(12));
  }
  expect(generateInviteCode(randomBytes)).toMatch(/^[a-km-np-z2-9]{12}$/u);
});

it('giới hạn tham gia theo schoolOnly và ánh xạ custom sang independent', async () => {
  const { app, tx, settings } = fixture();
  settings.features['group.join.schoolOnly'] = true;
  await expect(app.join(actor, id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  expect(tx.membership).toHaveBeenCalledWith(school, actor);
  expect(settings.lastContext).toEqual({
    group: id,
    school,
    groupKind: 'independent',
  });
  expect(tx.addMember).not.toHaveBeenCalled();
  settings.features['group.join.schoolOnly'] = false;
  settings.features['group.join.requireApproval'] = false;
  expect(await app.join(actor, id)).toEqual({ status: 'member' });
  expect(tx.addMember).toHaveBeenCalledWith(id, actor);
});

it('yêu cầu năng lực tham gia, xử lý chờ duyệt và giới hạn số lần từ chối theo config', async () => {
  const { app, tx, canJoin, settings } = fixture();
  canJoin.mockResolvedValueOnce(false);
  await expect(app.join(actor, id)).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  expect(tx.lockGroup).not.toHaveBeenCalled();
  canJoin.mockResolvedValueOnce(false);
  await expect(app.accept(actor, 'a'.repeat(12))).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  settings.features['group.join.schoolOnly'] = false;
  settings.features['group.join.requireApproval'] = true;
  tx.rejectedSince.mockResolvedValueOnce(3);
  await expect(app.join(actor, id)).rejects.toMatchObject({
    code: 'p1.conflict',
  });
  expect(tx.rejectedSince).toHaveBeenCalledWith(
    id,
    actor,
    new Date('2026-11-27T00:00:00Z'),
    3,
  );
  expect(tx.addRequest).not.toHaveBeenCalled();
  tx.rejectedSince.mockResolvedValueOnce(2);
  expect(await app.join(actor, id)).toEqual({ status: 'pending' });
  expect(tx.addRequest).toHaveBeenCalledWith(id, actor);
  expect(tx.addMember).not.toHaveBeenCalled();
});

it('tắt tạo mã mời theo feature và kiểm tra giới hạn số lượt, số giờ', async () => {
  const { app, tx, settings } = fixture();
  settings.features['group.join.inviteLinks'] = false;
  await expect(app.createInvite(owner, id, {})).rejects.toMatchObject({
    code: 'p1.forbidden',
  });
  settings.features['group.join.inviteLinks'] = true;
  await expect(
    app.createInvite(owner, id, { maxUses: 1001 }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  await expect(
    app.createInvite(owner, id, { expiresInHours: 721 }),
  ).rejects.toMatchObject({ code: 'p1.invalid_request' });
  expect(tx.addInvite).not.toHaveBeenCalled();
});
