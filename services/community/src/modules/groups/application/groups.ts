import { isInviteCode } from '../domain/invite-code.js';
import { GroupFailure } from './group-failure.js';
import type {
  Group,
  GroupDiscovery,
  GroupReader,
  GroupPermission,
  GroupStore,
  GroupTransaction,
} from './group-store.js';

export type GroupFeature =
  | 'group.join.schoolOnly'
  | 'group.join.requireApproval'
  | 'group.join.inviteLinks';
export type GroupSetting =
  | 'community.join.rejectionLimit'
  | 'community.join.cooldownDays'
  | 'community.invite.defaultHours'
  | 'community.invite.maxHours'
  | 'community.invite.maxUses'
  | 'community.group.pageSize';

export interface GroupSettings {
  get(
    key: GroupFeature,
    context: {
      school: string;
      group: string;
      groupKind: Exclude<Group['type'], 'custom'> | 'independent';
    },
  ): boolean;
  get(key: GroupSetting): number;
}

const millisecondsPerDay = 24 * 60 * 60 * 1000;
const member = { status: 'member' } as const;
const pending = { status: 'pending' } as const;

function found<T>(value: T | null | undefined): T {
  if (value == null) throw new GroupFailure('p1.not_found');
  return value;
}

function active(group: Group): void {
  if (group.status !== 'active') throw new GroupFailure('p1.conflict');
}

async function permissions(
  reader: GroupReader,
  actor: string,
  group: string,
  space?: string,
) {
  return found(await reader.permissions(actor, group, space));
}

async function requirePermission(
  reader: GroupReader,
  actor: string,
  group: string,
  flag: GroupPermission,
) {
  if (await reader.hasPermission(actor, group, flag)) return;
  found(await reader.membership(group, actor));
  throw new GroupFailure('p1.forbidden');
}

async function view(
  reader: GroupReader,
  actor: string,
  { ownerUserId: _owner, discoverability, joinPolicy, ...group }: Group,
) {
  const membership = await reader.membership(group.id, actor);
  return {
    ...group,
    ...(discoverability && { discoverability }),
    ...(joinPolicy && { joinPolicy }),
    membership,
    permissions: (membership
      ? await permissions(reader, actor, group.id)
      : 0n
    ).toString(),
  };
}

export function createSchool(
  tx: GroupTransaction,
  input: { name: string; ownerUserId: string | null },
) {
  return tx.insertGroup({
    ...input,
    type: 'school',
    parentId: null,
    schoolId: null,
    academicYear: null,
  });
}

export class Groups {
  private readonly store: GroupStore;
  private readonly settings: GroupSettings;
  private readonly canJoin: (actor: string) => Promise<boolean>;
  private readonly now: () => Date;

  constructor(
    store: GroupStore,
    settings: GroupSettings,
    canJoin: (actor: string) => Promise<boolean>,
    now = () => new Date(),
  ) {
    this.store = store;
    this.settings = settings;
    this.canJoin = canJoin;
    this.now = now;
  }

  private feature(key: GroupFeature, group: Group) {
    return this.settings.get(key, {
      school: group.schoolId,
      group: group.id,
      groupKind: group.type === 'custom' ? 'independent' : group.type,
    });
  }

  private async schoolAllows(
    tx: GroupTransaction,
    actor: string,
    group: Group,
  ) {
    if (
      group.type === 'school' ||
      !this.feature('group.join.schoolOnly', group)
    )
      return true;
    await tx.lockSchool(group.schoolId);
    return (await tx.membership(group.schoolId, actor))?.status === 'active';
  }

  async createSchool(
    actor: string,
    input: { name: string; ownerUserId: string | null },
  ) {
    return this.store.transaction(async (tx) => {
      const group = await createSchool(tx, input);
      return view(tx, actor, group);
    });
  }

  async createGroup(
    actor: string,
    input: {
      type: Exclude<Group['type'], 'school'>;
      parentId: string;
      name: string;
      academicYear: string | null;
      ownerUserId?: string | undefined;
    },
  ) {
    return this.store.transaction(async (tx) => {
      const parent = found(await tx.lockGroup(input.parentId));
      active(parent);
      if (parent.id !== parent.schoolId) await tx.lockSchool(parent.schoolId);
      if (
        !(await tx.hasPermission(actor, parent.schoolId, 'MANAGE_CHILD_GROUPS'))
      )
        throw new GroupFailure('p1.forbidden');
      const group = await tx.insertGroup({
        ...input,
        schoolId: parent.schoolId,
        ownerUserId: input.ownerUserId ?? actor,
      });
      return view(tx, actor, group);
    });
  }

  async group(actor: string, id: string) {
    return this.store.read(async (reader) =>
      view(reader, actor, found(await reader.findGroup(id))),
    );
  }

  async changeDiscovery(actor: string, id: string, value: GroupDiscovery) {
    return this.store.transaction(async (tx) => {
      const group = found(await tx.lockGroup(id));
      if (group.type === 'school') throw new GroupFailure('p1.not_found');
      await requirePermission(tx, actor, id, 'MANAGE_GROUP');
      active(group);
      return view(tx, actor, await tx.setDiscovery(id, value));
    });
  }

  async spaces(actor: string, id: string) {
    return this.store.read(async (reader) => {
      found(await reader.findGroup(id));
      const items = [];
      for (const space of await reader.spaces(id)) {
        items.push({
          ...space,
          permissions: (
            await permissions(reader, actor, id, space.id)
          ).toString(),
        });
      }
      return { items };
    });
  }

  async join(actor: string, id: string) {
    if (!(await this.canJoin(actor))) throw new GroupFailure('p1.forbidden');
    return this.store.transaction(async (tx) => {
      const group = found(await tx.lockGroup(id));
      active(group);
      const membership = await tx.membership(id, actor);
      if (membership?.status === 'banned')
        throw new GroupFailure('p1.forbidden');
      if (membership) return member;
      if (group.joinPolicy === 'invite_only')
        throw new GroupFailure('p1.forbidden');
      const requested = await tx.pending(id, actor);
      if (requested && group.joinPolicy !== 'open') return pending;
      if (!(await this.schoolAllows(tx, actor, group)))
        throw new GroupFailure('p1.forbidden');
      const limit = this.settings.get('community.join.rejectionLimit');
      const since = new Date(
        this.now().getTime() -
          millisecondsPerDay * this.settings.get('community.join.cooldownDays'),
      );
      if ((await tx.rejectedSince(id, actor, since, limit)) >= limit)
        throw new GroupFailure('p1.conflict');
      const approval = group.joinPolicy
        ? group.joinPolicy === 'request_approval'
        : this.feature('group.join.requireApproval', group);
      if (group.type === 'school' || approval) {
        await tx.addRequest(id, actor);
        return pending;
      }
      if (!(await tx.addMember(id, actor)))
        throw new GroupFailure('p1.forbidden');
      if (requested) await tx.cancelRequest(id, actor);
      return member;
    });
  }

  async cancel(actor: string, id: string) {
    return this.store.transaction(async (tx) => {
      active(found(await tx.lockGroup(id)));
      if (!(await tx.cancelRequest(id, actor)))
        throw new GroupFailure('p1.not_found');
    });
  }

  async leave(actor: string, id: string) {
    return this.store.transaction(async (tx) => {
      // Lớp đã lưu trữ chỉ đọc nhưng thành viên vẫn được rời nhóm.
      const group = found(await tx.lockGroup(id));
      const membership = found(await tx.membership(id, actor));
      if (membership.status === 'banned')
        throw new GroupFailure('p1.forbidden');
      if (group.ownerUserId === actor) throw new GroupFailure('p1.conflict');
      await tx.removeMember(id, actor);
    });
  }

  async requests(
    actor: string,
    id: string,
    {
      cursor,
      limit = this.settings.get('community.group.pageSize'),
    }: { cursor?: string | undefined; limit?: number | undefined },
  ) {
    return this.store.read(async (reader) => {
      await requirePermission(reader, actor, id, 'APPROVE_JOIN_REQUESTS');
      const rows = await reader.pendingRequests(id, cursor, limit + 1);
      const items = rows.slice(0, limit);
      return {
        items,
        nextCursor: rows.length > limit ? items.at(-1)!.id : null,
      };
    });
  }

  async decide(
    actor: string,
    requestId: string,
    status: 'approved' | 'rejected',
  ) {
    return this.store.transaction(async (tx) => {
      const id = found(await tx.requestGroup(requestId));
      const group = found(await tx.lockGroup(id));
      await requirePermission(tx, actor, id, 'APPROVE_JOIN_REQUESTS');
      active(group);
      const request = found(await tx.lockRequest(requestId));
      if (request.status !== 'pending') throw new GroupFailure('p1.conflict');
      if (status === 'approved' && group.joinPolicy === 'invite_only')
        throw new GroupFailure('p1.conflict');
      if (status === 'approved' && !(await tx.addMember(id, request.userId)))
        throw new GroupFailure('p1.conflict');
      await tx.decideRequest(requestId, status, actor);
    });
  }

  async createInvite(
    actor: string,
    id: string,
    input: {
      maxUses?: number | undefined;
      expiresInHours?: number | undefined;
    },
  ) {
    return this.store.transaction(async (tx) => {
      const group = found(await tx.lockGroup(id));
      active(group);
      await requirePermission(tx, actor, id, 'INVITE_MEMBERS');
      if (!this.feature('group.join.inviteLinks', group))
        throw new GroupFailure('p1.forbidden');
      const hours =
        input.expiresInHours ??
        this.settings.get('community.invite.defaultHours');
      const maxUses = this.settings.get('community.invite.maxUses');
      const uses = input.maxUses ?? maxUses;
      if (
        hours > this.settings.get('community.invite.maxHours') ||
        uses > maxUses
      )
        throw new GroupFailure('p1.invalid_request');
      const invite = await tx.addInvite(id, actor, uses, hours);
      if (!invite) throw new GroupFailure('p1.conflict');
      return invite;
    });
  }

  async invites(actor: string, id: string) {
    return this.store.read(async (reader) => {
      await requirePermission(reader, actor, id, 'INVITE_MEMBERS');
      return { items: await reader.activeInvites(id) };
    });
  }

  async revoke(actor: string, id: string, inviteId: string) {
    return this.store.transaction(async (tx) => {
      const group = found(await tx.lockGroup(id));
      const creator = found(await tx.inviteCreator(id, inviteId));
      if (creator !== actor)
        await requirePermission(tx, actor, id, 'MANAGE_GROUP');
      active(group);
      await tx.revokeInvite(id, inviteId);
    });
  }

  async accept(actor: string, code: string) {
    if (!isInviteCode(code)) throw new GroupFailure('p1.not_found');
    // Tạo tài khoản cá nhân qua giao dịch riêng trước khi giữ khóa nhóm.
    const eligible = await this.canJoin(actor);
    return this.store.transaction(async (tx) => {
      const id = found(await tx.inviteGroup(code));
      const group = found(await tx.lockGroup(id));
      const invite = found(await tx.lockInvite(code));
      if (!invite.usable || group.status !== 'active')
        throw new GroupFailure('p1.not_found');
      const membership = await tx.membership(id, actor);
      if (membership?.status === 'banned')
        throw new GroupFailure('p1.not_found');
      if (!eligible) throw new GroupFailure('p1.forbidden');
      if (membership) return member;
      if (
        !(await this.schoolAllows(tx, actor, group)) ||
        !(await tx.addMember(id, actor))
      )
        throw new GroupFailure('p1.not_found');
      await tx.consumeInvite(invite.id);
      await tx.cancelRequest(id, actor);
      return member;
    });
  }

  async transfer(actor: string, id: string, userId: string) {
    return this.store.transaction(async (tx) => {
      const group = found(await tx.lockGroup(id));
      found(await tx.membership(id, actor));
      if (group.ownerUserId !== actor) throw new GroupFailure('p1.forbidden');
      active(group);
      if (!(await tx.transferOwner(id, userId)))
        throw new GroupFailure('p1.conflict');
    });
  }
}
