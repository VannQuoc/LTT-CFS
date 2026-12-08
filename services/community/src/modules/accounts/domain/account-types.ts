export type AccountType =
  'personal' | 'school_page' | 'group_page' | 'confession_page';

interface AccountCapabilities {
  canLogin: boolean;
  canJoinGroups: boolean;
  canReceiveMessages: boolean;
  canPostOfficialNews: boolean;
  canActAs: boolean;
  canPostAnonymousOnBehalf: boolean;
  canHaveFollowers: boolean;
  searchable: 'user_setting' | 'always';
  hasManagers: boolean;
}

const page = {
  canLogin: false,
  canJoinGroups: false,
  canReceiveMessages: true,
  canPostOfficialNews: false,
  canActAs: true,
  canPostAnonymousOnBehalf: false,
  canHaveFollowers: true,
  searchable: 'always',
  hasManagers: true,
} as const;

class PersonalAccountType {
  readonly type = 'personal';
  readonly capabilities = {
    canLogin: true,
    canJoinGroups: true,
    canReceiveMessages: true,
    canPostOfficialNews: false,
    canActAs: false,
    canPostAnonymousOnBehalf: false,
    canHaveFollowers: true,
    searchable: 'user_setting',
    hasManagers: false,
  } as const;
}

class SchoolPageAccountType {
  readonly type = 'school_page';
  readonly capabilities = { ...page, canPostOfficialNews: true };
}

class GroupPageAccountType {
  readonly type = 'group_page';
  readonly capabilities = page;
}

class ConfessionPageAccountType {
  readonly type = 'confession_page';
  readonly capabilities = {
    ...page,
    canReceiveMessages: false,
    canActAs: false,
    canPostAnonymousOnBehalf: true,
  };
}

export class AccountTypeRegistry {
  readonly #types = new Map<AccountType, Readonly<AccountCapabilities>>(
    [
      new PersonalAccountType(),
      new SchoolPageAccountType(),
      new GroupPageAccountType(),
      new ConfessionPageAccountType(),
    ].map(({ type, capabilities }) => [type, Object.freeze(capabilities)]),
  );

  capabilities(type: AccountType): Readonly<AccountCapabilities> {
    const capabilities = this.#types.get(type);
    if (!capabilities) throw new Error('Loại tài khoản chưa đăng ký.');
    return capabilities;
  }
}

const registry = new AccountTypeRegistry();
export const capabilities = (type: AccountType) => registry.capabilities(type);
