import { expect, it } from 'vitest';
import {
  auditItem,
  badgeKind,
  memberQuery,
  newRole,
  newTag,
  overwriteItem,
  reorderRoles,
  setOverwrite,
  updateRole,
  updateSpace,
  updateTag,
} from '../src/index.js';

const id = '018fa0c2-a275-7aa0-8ea3-4142ddd782c3';

it('chuẩn hoá tên, chặn khóa thừa và yêu cầu có trường cập nhật', () => {
  expect(newRole.parse({ name: ' Role ' })).toEqual({ name: 'Role' });
  expect(newRole.safeParse({ name: 'Role', position: 5 }).success).toBe(false);
  expect(newRole.safeParse({ name: 'Role', color: 0x1000000 }).success).toBe(
    false,
  );
  expect(newRole.safeParse({ name: 'Role', color: null }).success).toBe(true);
  expect(newTag.safeParse({ name: ' '.repeat(5) }).success).toBe(false);
  expect(newTag.safeParse({ name: 'x'.repeat(51) }).success).toBe(false);
  for (const schema of [updateRole, updateSpace, updateTag]) {
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ name: 'Hợp lệ', unknown: true }).success).toBe(
      false,
    );
  }
  expect(updateSpace.safeParse({ position: -1 }).success).toBe(false);
});

it('kiểm tra danh sách role, phần giao quyền và giới hạn trang', () => {
  expect(reorderRoles.safeParse({ roleIds: [] }).success).toBe(false);
  expect(
    reorderRoles.safeParse({ roleIds: [id, id.toUpperCase()] }).success,
  ).toBe(false);
  expect(reorderRoles.safeParse({ roleIds: [id] }).success).toBe(true);
  expect(setOverwrite.safeParse({ allow: '3', deny: '1' }).success).toBe(false);
  expect(setOverwrite.safeParse({ allow: 'không', deny: '1' }).success).toBe(
    false,
  );
  expect(setOverwrite.safeParse({ allow: '2', deny: '1' }).success).toBe(true);
  expect(
    overwriteItem.safeParse({
      targetType: 'tag',
      targetId: id,
      allow: '2',
      deny: '1',
    }).success,
  ).toBe(false);
  expect(memberQuery.parse({ limit: '100', cursor: id })).toEqual({
    limit: 100,
    cursor: id,
  });
  for (const limit of ['1e1', '0', '101', '1.5'])
    expect(memberQuery.safeParse({ limit }).success).toBe(false);
});

it('giới hạn loại huy hiệu, hành động nhật ký và chi tiết dạng scalar', () => {
  expect(badgeKind.safeParse('official_group_page').success).toBe(true);
  expect(badgeKind.safeParse('custom').success).toBe(false);
  const entry = {
    id,
    actorUserId: id,
    action: 'role.create',
    targetType: 'role',
    targetId: id,
    createdAt: '2026-12-04T00:00:00Z',
  };
  expect(
    auditItem.safeParse({
      ...entry,
      details: { position: 1, permissions: '2' },
    }).success,
  ).toBe(true);
  expect(
    auditItem.safeParse({ ...entry, details: { nested: { id } } }).success,
  ).toBe(false);
  expect(
    auditItem.safeParse({ ...entry, action: 'invented', details: {} }).success,
  ).toBe(false);
});
