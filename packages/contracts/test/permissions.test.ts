import { expect, it } from 'vitest';
import {
  hasPermission,
  parsePermissionString,
  permissionBit,
  permissionFlags,
  permissionSets,
  permissionsFromWire,
  permissionsWire,
  toPermissionString,
} from '../src/index.js';

it('giữ nguyên thứ tự và vị trí của các bit quyền đã đăng ký', () => {
  const expected = [
    'VIEW_SPACE',
    'POST',
    'COMMENT',
    'REACT',
    'ATTACH_MEDIA',
    'POST_ANONYMOUS',
    'MENTION_EVERYONE',
    'CREATE_POLL',
    'PIN_POSTS',
    'MANAGE_POSTS',
    'MANAGE_COMMENTS',
    'INVITE_MEMBERS',
    'APPROVE_JOIN_REQUESTS',
    'KICK_MEMBERS',
    'BAN_MEMBERS',
    'TIMEOUT_MEMBERS',
    'MANAGE_ROLES',
    'MANAGE_TAGS',
    'MANAGE_SPACES',
    'MANAGE_GROUP',
    'VIEW_AUDIT_LOG',
    'MODERATE_REPORTS',
    'SANCTION_USERS',
    'VIEW_ANONYMOUS_AUTHOR',
    'GRANT_BADGES',
    'POST_OFFICIAL_NEWS',
    'MANAGE_CAMPUS_DATA',
    'MANAGE_CHILD_GROUPS',
    'MANAGE_SCHOOL_SETTINGS',
    'ADMINISTRATOR',
    'MODERATE_PLACES',
  ];
  expect(permissionFlags).toEqual(expected);
  expect(Object.isFrozen(permissionFlags)).toBe(true);
  expect(permissionFlags.length - 1).toBeLessThanOrEqual(62);
  expect(new Set(permissionFlags).size).toBe(permissionFlags.length);
  expect(new Set(Object.values(permissionBit)).size).toBe(
    permissionFlags.length,
  );
  for (const [index, name] of permissionFlags.entries()) {
    expect(permissionBit[name]).toBe(1n << BigInt(index));
    expect(hasPermission(permissionSets.all, name)).toBe(true);
    expect(hasPermission(0n, name)).toBe(false);
  }
  for (const bits of Object.values(permissionSets)) {
    expect(bits & ~permissionSets.all).toBe(0n);
  }
});

it.each([
  '-1',
  '00',
  '01',
  '2147483648',
  '9223372036854775808',
  '10000000000000000000',
  'abc',
  '1a',
  '1\n',
  ' 1',
  '',
  '+1',
])('từ chối quyền dạng chuỗi %j không hợp lệ', (value) => {
  expect(permissionsWire.safeParse(value).success).toBe(false);
  expect(permissionsFromWire.safeParse(value).success).toBe(false);
  expect(() => parsePermissionString(value)).toThrow();
});

it.each([0n, permissionSets.all])(
  'chuyển đổi hai chiều bit quyền %s',
  (bits) => {
    const value = toPermissionString(bits);
    expect(value).toBe(bits === 0n ? '0' : '2147483647');
    expect(permissionsWire.parse(value)).toBe(value);
    expect(permissionsFromWire.parse(value)).toBe(bits);
    expect(parsePermissionString(value)).toBe(bits);
  },
);
