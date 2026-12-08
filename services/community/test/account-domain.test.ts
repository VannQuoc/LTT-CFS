import { expect, it } from 'vitest';
import { capabilities } from '../src/modules/accounts/domain/account-types.js';
import {
  generateHandle,
  normaliseHandle,
} from '../src/modules/accounts/domain/handles.js';
import { canPerform } from '../src/modules/accounts/domain/page-managers.js';
import type {
  AssignableRole,
  ManagerRole,
} from '../src/modules/accounts/domain/page-managers.js';

it.each([
  [
    'personal',
    true,
    true,
    true,
    false,
    false,
    true,
    'user_setting',
    false,
    false,
  ],
  ['school_page', false, false, true, true, false, true, 'always', true, true],
  ['group_page', false, false, true, false, false, true, 'always', true, true],
  [
    'confession_page',
    false,
    false,
    false,
    false,
    true,
    true,
    'always',
    true,
    false,
  ],
] as const)(
  'khai báo đủ năng lực của %s',
  (
    type,
    canLogin,
    canJoinGroups,
    canReceiveMessages,
    canPostOfficialNews,
    canPostAnonymousOnBehalf,
    canHaveFollowers,
    searchable,
    hasManagers,
    canActAs,
  ) => {
    expect(capabilities(type)).toEqual({
      canLogin,
      canJoinGroups,
      canReceiveMessages,
      canPostOfficialNews,
      canPostAnonymousOnBehalf,
      canHaveFollowers,
      searchable,
      hasManagers,
      canActAs,
    });
    expect(Object.isFrozen(capabilities(type))).toBe(true);
  },
);

const roles = ['owner', 'admin', 'editor'] as const;
it.each([
  ['postAsPage', roles],
  ['editOwnPagePost', roles],
  ['editOthersPagePost', ['owner', 'admin']],
  ['readInbox', ['owner', 'admin']],
  ['editProfile', ['owner', 'admin']],
  ['transferOwnership', ['owner']],
  ['deletePage', ['owner']],
] as const)('tra quyền %s cho đủ ba vai trò', (action, allowed) => {
  const expected: readonly ManagerRole[] = allowed;
  for (const role of roles)
    expect(canPerform(role, action)).toBe(expected.includes(role));
});

it('tra quyền quản lý cho mọi vai trò, vai trò đích và thao tác đổi vai trò', () => {
  const newRoles: readonly (AssignableRole | undefined)[] = [
    undefined,
    'admin',
    'editor',
  ];
  for (const role of roles) {
    expect(canPerform(role, 'manageManagers')).toBe(false);
    for (const targetRole of roles) {
      for (const newRole of newRoles) {
        const expected =
          (role === 'owner' && targetRole !== 'owner') ||
          (role === 'admin' &&
            targetRole === 'editor' &&
            newRole === undefined);
        expect(
          canPerform(role, 'manageManagers', {
            targetRole,
            ...(newRole ? { newRole } : {}),
          }),
        ).toBe(expected);
      }
    }
  }
});

it('sinh 10 ký tự base32 với tiền tố u và chuẩn hoá tên tra cứu', () => {
  expect(
    generateHandle((size) => {
      expect(size).toBe(10);
      return Uint8Array.from([0, 1, 25, 26, 27, 28, 29, 30, 31, 255]);
    }),
  ).toBe('uabz2345677');
  expect(normaliseHandle('  LTT_Confession ')).toBe('ltt_confession');
});
