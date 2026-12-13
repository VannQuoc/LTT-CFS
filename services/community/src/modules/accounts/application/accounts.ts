import { capabilities } from '../domain/account-types.js';
import type { AccountType } from '../domain/account-types.js';
import { canPerform } from '../domain/page-managers.js';
import type { AssignableRole, ManagerRole } from '../domain/page-managers.js';

type Profile = {
  handle: string;
  displayName: string;
  bio: string;
  schoolId: string | null;
};

export type ProfileMedia = {
  avatarMediaId?: string | null | undefined;
  bannerMediaId?: string | null | undefined;
};

export type SocialLink = { platform: string; url: string; visible: boolean };
type LinkLimits = {
  max: number;
  hosts: Partial<Record<SocialLink['platform'], readonly string[]>>;
};

export type PublicAccount = Profile & {
  id: string;
  type: AccountType;
};

export type Account = PublicAccount &
  ProfileMedia & {
    handleChangedAt: string | null;
    socialLinks?: SocialLink[];
  };

export type ProfileUpdate = {
  [Key in keyof Profile]?: Profile[Key] | undefined;
} & ProfileMedia & { socialLinks?: SocialLink[] | undefined };

export interface PageInput extends Profile {
  type: Exclude<AccountType, 'personal'>;
  groupId: string | null;
  ownerUserId: string;
}

export type Manager = {
  userId: string;
  role: ManagerRole;
  addedAt: string;
};

export interface AccountLimits {
  reserveDays: number;
  reserved: readonly string[];
  displayNameMaxLength: number;
  bioMaxLength: number;
  maxManagers: number;
  socialLinks?: LinkLimits;
}

export interface AccountTransaction {
  lockMine(userId: string): Promise<Account | undefined>;
  lockAccount(id: string): Promise<Account | undefined>;
  groupType(id: string): Promise<string | undefined>;
  claimHandle(handle: string, previous?: Account): Promise<boolean>;
  updateProfile(
    account: Account,
    input: ProfileUpdate,
    reserveDays: number,
  ): Promise<Account>;
  insertPage(input: PageInput): Promise<PublicAccount>;
  managers(id: string): Promise<readonly Manager[]>;
  insertManager(id: string, userId: string, role: ManagerRole): Promise<void>;
  setRole(id: string, userId: string, role: ManagerRole): Promise<void>;
  removeManager(id: string, userId: string): Promise<void>;
}

export interface AccountStore {
  findMine(userId: string): Promise<Account | undefined>;
  tryCreateMine(userId: string, handle: string): Promise<Account | undefined>;
  byHandle(handle: string, viewer: string): Promise<PublicAccount | undefined>;
  transaction<T>(run: (tx: AccountTransaction) => Promise<T>): Promise<T>;
}

type AccountProblem =
  'p1.conflict' | 'p1.forbidden' | 'p1.invalid_request' | 'p1.not_found';

export class AccountFailure extends Error {
  readonly code: AccountProblem;

  constructor(code: AccountProblem) {
    super(code);
    this.code = code;
  }
}

type PageContext = {
  tx: AccountTransaction;
  managers: readonly Manager[];
  actor: Manager;
};

function findManager(managers: readonly Manager[], userId: string) {
  return managers.find((manager) => manager.userId === userId.toLowerCase());
}

function requireManager(managers: readonly Manager[], userId: string) {
  const manager = findManager(managers, userId);
  if (!manager) throw new AccountFailure('p1.not_found');
  return manager;
}

async function checkSchool(
  tx: AccountTransaction,
  id: string | null | undefined,
) {
  if (id && (await tx.groupType(id)) !== 'school')
    throw new AccountFailure('p1.invalid_request');
}

async function claimHandle(
  tx: AccountTransaction,
  handle: string,
  reserved: readonly string[],
  previous?: Account,
) {
  if (reserved.includes(handle) || !(await tx.claimHandle(handle, previous)))
    throw new AccountFailure('p1.conflict');
}

export class Accounts {
  readonly #store: AccountStore;
  readonly #generate: () => string;
  readonly #creationAttempts: () => number;

  constructor(
    store: AccountStore,
    generate: () => string,
    creationAttempts: () => number,
  ) {
    this.#store = store;
    this.#generate = generate;
    this.#creationAttempts = creationAttempts;
  }

  async getOrCreateMine(userId: string, reserved: readonly string[] = []) {
    const existing = await this.#store.findMine(userId);
    if (existing) return existing;
    const maxAttempts = this.#creationAttempts();
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const handle = this.#generate();
      if (reserved.includes(handle)) continue;
      const created = await this.#store.tryCreateMine(userId, handle);
      if (created) return created;
      const concurrent = await this.#store.findMine(userId);
      if (concurrent) return concurrent;
    }
    throw new AccountFailure('p1.conflict');
  }

  async updateMine(
    userId: string,
    input: ProfileUpdate,
    limits: AccountLimits,
  ) {
    if (
      (input.displayName?.length ?? 0) > limits.displayNameMaxLength ||
      (input.bio?.length ?? 0) > limits.bioMaxLength
    )
      throw new AccountFailure('p1.invalid_request');

    const links = input.socialLinks?.map((link) => {
      const url = new URL(link.url);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        !limits.socialLinks?.hosts[link.platform]?.includes(url.hostname)
      )
        throw new AccountFailure('p1.invalid_request');
      return { ...link, url: url.href };
    });
    if (links && (!limits.socialLinks || links.length > limits.socialLinks.max))
      throw new AccountFailure('p1.invalid_request');

    return this.#store.transaction(async (tx) => {
      const account = await tx.lockMine(userId);
      if (!account) throw new AccountFailure('p1.not_found');
      await checkSchool(tx, input.schoolId);
      if (input.handle !== undefined && input.handle !== account.handle) {
        await claimHandle(tx, input.handle, limits.reserved, account);
      } else if (
        input.displayName === undefined &&
        input.bio === undefined &&
        input.schoolId === undefined &&
        links === undefined &&
        input.avatarMediaId === undefined &&
        input.bannerMediaId === undefined
      ) {
        return account;
      }
      return tx.updateProfile(
        account,
        { ...input, ...(links && { socialLinks: links }) },
        limits.reserveDays,
      );
    });
  }

  async byHandle(handle: string, viewer: string) {
    const account = await this.#store.byHandle(handle, viewer);
    if (!account) throw new AccountFailure('p1.not_found');
    return account;
  }

  async createPage(input: PageInput, reserved: readonly string[]) {
    return this.#store.transaction(async (tx) => {
      await checkSchool(tx, input.schoolId);
      if (input.groupId && !(await tx.groupType(input.groupId)))
        throw new AccountFailure('p1.invalid_request');
      await claimHandle(tx, input.handle, reserved);
      const page = await tx.insertPage(input);
      await tx.insertManager(page.id, input.ownerUserId, 'owner');
      return page;
    });
  }

  listManagers(actorId: string, id: string) {
    return this.#withPage(actorId, id, async ({ managers }) => ({
      items: [...managers],
    }));
  }

  addManager(
    actorId: string,
    id: string,
    userId: string,
    role: AssignableRole,
    maxManagers: number,
  ) {
    return this.#withPage(actorId, id, async ({ tx, managers, actor }) => {
      if (!canPerform(actor.role, 'manageManagers', { targetRole: role }))
        throw new AccountFailure('p1.forbidden');
      if (findManager(managers, userId) || managers.length >= maxManagers)
        throw new AccountFailure('p1.conflict');
      await tx.insertManager(id, userId, role);
    });
  }

  changeManagerRole(
    actorId: string,
    id: string,
    userId: string,
    role: AssignableRole,
  ) {
    return this.#withPage(actorId, id, async ({ tx, managers, actor }) => {
      if (
        !canPerform(actor.role, 'manageManagers', {
          targetRole: 'editor',
          newRole: role,
        })
      )
        throw new AccountFailure('p1.forbidden');
      const target = requireManager(managers, userId);
      if (
        !canPerform(actor.role, 'manageManagers', {
          targetRole: target.role,
          newRole: role,
        })
      )
        throw new AccountFailure('p1.forbidden');
      await tx.setRole(id, target.userId, role);
    });
  }

  removeManager(actorId: string, id: string, userId: string) {
    return this.#withPage(actorId, id, async ({ tx, managers, actor }) => {
      const self = actor.userId === userId.toLowerCase();
      if (self && actor.role === 'owner')
        throw new AccountFailure('p1.conflict');
      if (
        !self &&
        !canPerform(actor.role, 'manageManagers', { targetRole: 'editor' })
      )
        throw new AccountFailure('p1.forbidden');
      const target = requireManager(managers, userId);
      if (
        !self &&
        !canPerform(actor.role, 'manageManagers', { targetRole: target.role })
      )
        throw new AccountFailure('p1.forbidden');
      await tx.removeManager(id, target.userId);
    });
  }

  transferOwnership(actorId: string, id: string, userId: string) {
    return this.#withPage(actorId, id, async ({ tx, managers, actor }) => {
      if (!canPerform(actor.role, 'transferOwnership'))
        throw new AccountFailure('p1.forbidden');
      const target = requireManager(managers, userId);
      if (target.userId === actor.userId) return;
      await tx.setRole(id, actor.userId, 'admin');
      await tx.setRole(id, target.userId, 'owner');
    });
  }

  #withPage<T>(
    actorId: string,
    id: string,
    run: (context: PageContext) => Promise<T>,
  ) {
    return this.#store.transaction(async (tx) => {
      const account = await tx.lockAccount(id);
      if (!account || !capabilities(account.type).hasManagers)
        throw new AccountFailure('p1.not_found');
      const managers = await tx.managers(id);
      return run({ tx, managers, actor: requireManager(managers, actorId) });
    });
  }
}
