import { expect, it } from 'vitest';
import {
  createdInvite,
  groupItem,
  inviteCodeParams,
  inviteItem,
  joinRequestQuery,
  newGroup,
  newInvite,
  newSchool,
  permissionString,
  transferGroupOwner,
} from '../src/index.js';

const id = '019aeabc-0000-7000-8000-000000000001';
const owner = '085383c8-bc94-4aad-b289-11d0a270891e';

it('tỉa khoảng trắng, mặc định năm học và chỉ nhận năm học liên tiếp cho lớp', () => {
  const input = { type: 'class', parentId: id, name: '  Lớp thử  ' };
  expect(newGroup.parse(input)).toMatchObject({
    name: 'Lớp thử',
    academicYear: null,
  });
  expect(
    newGroup.parse({ ...input, academicYear: '2026-2027', ownerUserId: owner }),
  ).toMatchObject({ academicYear: '2026-2027', ownerUserId: owner });
  for (const invalid of [
    { academicYear: '2026-2028' },
    { academicYear: '2026-26' },
    { academicYear: '2027-2026' },
    { academicYear: '2026-2027', type: 'club' },
    { type: 'school' },
    { parentId: owner },
    { name: '  ' },
    { name: 'a'.repeat(101) },
    { ownerUserId: 'bad' },
    { status: 'active' },
  ])
    expect(newGroup.safeParse({ ...input, ...invalid }).success).toBe(false);
  expect(newSchool.parse({ name: ' Trường ' })).toEqual({
    name: 'Trường',
    ownerUserId: null,
  });
  expect(
    newSchool.safeParse({ name: 'Trường', ownerUserId: owner }).success,
  ).toBe(true);
  expect(newSchool.safeParse({ name: 'Trường', parentId: id }).success).toBe(
    false,
  );
});

it('xác thực trang yêu cầu, quyền dạng chuỗi và không lộ chủ nhóm trong DTO', () => {
  expect(joinRequestQuery.parse({ cursor: id, limit: '100' })).toEqual({
    cursor: id,
    limit: 100,
  });
  expect(joinRequestQuery.parse({})).toEqual({});
  for (const value of [
    { limit: '0' },
    { limit: '101' },
    { limit: '1e1' },
    { limit: 1.5 },
    { cursor: owner },
    { cursor: id, extra: 'x' },
  ])
    expect(joinRequestQuery.safeParse(value).success).toBe(false);
  expect(permissionString.parse('0')).toBe('0');
  for (const value of [0, '01', '-1', '2147483648'])
    expect(permissionString.safeParse(value).success).toBe(false);
  const school = {
    id,
    type: 'school',
    schoolId: id,
    parentId: null,
    name: 'Trường',
    academicYear: null,
    status: 'active',
    membership: null,
    permissions: '0',
  };
  expect(groupItem.parse(school)).toEqual(school);
  expect(groupItem.safeParse({ ...school, ownerUserId: owner }).success).toBe(
    false,
  );
  expect(transferGroupOwner.safeParse({ userId: owner }).success).toBe(true);
  expect(transferGroupOwner.safeParse({ userId: 'bad' }).success).toBe(false);
});

it('chỉ DTO tạo lời mời có mã, giới hạn số nguyên và độ dài mã', () => {
  const expiresAt = '2026-12-05T00:00:00Z';
  const created = { id, code: 'abcde2345678', maxUses: 1, expiresAt };
  expect(createdInvite.parse(created)).toEqual(created);
  for (const code of [
    'a'.repeat(11),
    'o'.repeat(12),
    'A'.repeat(12),
    'a'.repeat(13),
  ])
    expect(createdInvite.safeParse({ ...created, code }).success).toBe(false);
  const item = { id, createdBy: owner, maxUses: 1, uses: 0, expiresAt };
  expect(inviteItem.parse(item)).toEqual(item);
  expect(inviteItem.safeParse({ ...item, code: created.code }).success).toBe(
    false,
  );
  for (const input of [
    { maxUses: 0 },
    { expiresInHours: 0 },
    { expiresInHours: 1.5 },
    { maxUses: '1' },
    { code: created.code },
  ])
    expect(newInvite.safeParse(input).success).toBe(false);
  expect(newInvite.parse({ maxUses: 1, expiresInHours: 1 })).toEqual({
    maxUses: 1,
    expiresInHours: 1,
  });
  expect(inviteCodeParams.safeParse({ code: '' }).success).toBe(false);
  expect(inviteCodeParams.safeParse({ code: 'a'.repeat(64) }).success).toBe(
    true,
  );
  expect(inviteCodeParams.safeParse({ code: 'a'.repeat(65) }).success).toBe(
    false,
  );
});
