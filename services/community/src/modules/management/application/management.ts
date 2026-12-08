import { badgeIssuers } from '../domain/policy.js';
import type {
  BadgeKind,
  Hierarchy,
  ManagementPermission,
  ManagementPolicy,
} from '../domain/policy.js';
import type {
  ManagementSession,
  ManagementStore,
  Overwrite,
  Query,
  RoleState,
  Space,
} from './store.js';

type Setting =
  | 'community.role.maxPerGroup'
  | 'community.space.maxPerGroup'
  | 'community.tag.maxPerGroup'
  | 'community.tag.maxPerMember'
  | 'community.moderation.maxTimeoutMinutes'
  | 'community.member.pageSize'
  | 'community.audit.pageSize';

type Scope = Hierarchy & {
  actor: string;
  ownerUserId: string | null;
  school: boolean;
};
type RoleInput = {
  name?: string | undefined;
  color?: RoleState['color'] | undefined;
  permissions?: string | undefined;
};
type Moderation = 'kick' | 'ban' | 'unban' | 'timeout';
const moderationPermissions = {
  kick: 'KICK_MEMBERS',
  ban: 'BAN_MEMBERS',
  unban: 'BAN_MEMBERS',
  timeout: 'TIMEOUT_MEMBERS',
} as const;

function page<T>(rows: readonly T[], limit: number, key: (item: T) => string) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > limit && last ? key(last) : null };
}

export class Management {
  private found<T>(value: T | null | undefined): T {
    if (value == null) throw this.policy.failure('p1.not_found');
    return value;
  }

  private allow(condition: boolean) {
    if (!condition) throw this.policy.failure('p1.forbidden');
  }

  private state(condition: boolean) {
    if (!condition) throw this.policy.failure('p1.conflict');
  }

  private readonly policy: ManagementPolicy;
  private readonly store: ManagementStore;
  private readonly settings: { get(key: Setting): number };

  constructor(
    store: ManagementStore,
    settings: { get(key: Setting): number },
    policy: ManagementPolicy,
  ) {
    this.store = store;
    this.settings = settings;
    this.policy = policy;
  }

  private async scope(
    tx: ManagementSession,
    actor: string,
    flag?: ManagementPermission,
    space?: string,
  ): Promise<Scope> {
    const snapshot = this.found(await tx.actor(actor, space));
    const member = this.found(snapshot.member);
    if (member.status !== 'active') throw this.policy.failure('p1.not_found');
    const { ownerUserId, permissions: actorPermissions } = snapshot;
    if (flag) this.allow(this.policy.hasPermission(actorPermissions, flag));
    return {
      actor,
      ownerUserId,
      actorPermissions,
      isOwner: actor === ownerUserId,
      actorHighest: this.policy.highestPosition(member.roles),
      school: snapshot.school,
    };
  }

  private read<T>(
    actor: string,
    id: string,
    flag: ManagementPermission | undefined,
    run: (tx: ManagementSession, scope: Scope) => Promise<T>,
    space?: string,
  ) {
    return this.store.read(id, async (tx) =>
      run(tx, await this.scope(tx, actor.toLowerCase(), flag, space)),
    );
  }

  private write<T>(
    actor: string,
    id: string,
    flag: ManagementPermission | undefined,
    run: (tx: ManagementSession, scope: Scope) => Promise<T>,
    space?: string,
  ) {
    return this.store.transaction(id, async (tx) => {
      const status = this.found(await tx.lockGroup());
      const scope = await this.scope(tx, actor.toLowerCase(), flag, space);
      this.state(status === 'active');
      return run(tx, scope);
    });
  }

  private checkMember(
    scope: Scope,
    id: string,
    roles: readonly { position: number }[],
  ) {
    this.state(id !== scope.ownerUserId);
    this.allow(this.policy.outranksMember(scope, roles));
  }

  roles(actor: string, id: string) {
    return this.read(actor, id, undefined, async (tx) => ({
      items: await tx.roles(),
    }));
  }

  createRole(actor: string, id: string, input: RoleInput & { name: string }) {
    return this.write(actor, id, 'MANAGE_ROLES', async (tx, scope) => {
      const roles = await tx.roles();
      this.state(
        roles.length < this.settings.get('community.role.maxPerGroup'),
      );
      const position = scope.isOwner
        ? this.policy.highestPosition(roles) + 1
        : scope.actorHighest;
      this.allow(position > 0);
      const permissions =
        input.permissions ?? this.policy.toPermissionString(0n);
      this.allow(
        this.policy.canGrant(
          scope,
          this.policy.parsePermissionString(permissions),
        ),
      );
      if (!scope.isOwner) await tx.shiftRoles(position, 1);
      const role = await tx.insertRole({
        name: input.name,
        color: input.color ?? null,
        permissions,
        position,
      });
      await tx.audit(scope.actor, {
        action: 'role.create',
        targetType: 'role',
        targetId: role.id,
        details: { position, permissions },
      });
      return role;
    });
  }

  updateRole(actor: string, id: string, roleId: string, input: RoleInput) {
    return this.write(actor, id, 'MANAGE_ROLES', async (tx, scope) => {
      const current = this.found(
        (await tx.roles()).find((role) => role.id === roleId),
      );
      this.allow(this.policy.manageableRole(scope, current.position));
      this.state(
        !current.isEveryone ||
          input.name === undefined ||
          input.name === current.name,
      );
      if (input.permissions !== undefined)
        this.allow(
          this.policy.canGrant(
            scope,
            this.policy.parsePermissionString(input.permissions),
          ),
        );
      const updated = await tx.updateRole(roleId, {
        name: input.name ?? current.name,
        color: input.color === undefined ? current.color : input.color,
        permissions: input.permissions ?? current.permissions,
        position: current.position,
      });
      await tx.audit(scope.actor, {
        action: 'role.update',
        targetType: 'role',
        targetId: roleId,
        details: { permissions: updated.permissions },
      });
      return updated;
    });
  }

  reorderRoles(actor: string, id: string, ids: string[]) {
    return this.write(actor, id, 'MANAGE_ROLES', async (tx, scope) => {
      const roles = (await tx.roles()).filter((role) => !role.isEveryone);
      const byId = new Map(roles.map((role) => [role.id, role]));
      const requested = ids.map((roleId) => this.found(byId.get(roleId)));
      this.state(
        new Set(ids).size === roles.length && ids.length === roles.length,
      );
      for (const [index, role] of requested.entries()) {
        const position = index + 1;
        if (role.position !== position)
          this.allow(
            this.policy.manageableRole(scope, role.position) &&
              (scope.isOwner || position < scope.actorHighest),
          );
      }
      await tx.reorderRoles(ids);
      await tx.audit(scope.actor, {
        action: 'role.reorder',
        targetType: 'role',
        targetId: id,
        details: { count: ids.length },
      });
    });
  }

  deleteRole(actor: string, id: string, roleId: string) {
    return this.write(actor, id, 'MANAGE_ROLES', async (tx, scope) => {
      const role = this.found(
        (await tx.roles()).find((candidate) => candidate.id === roleId),
      );
      this.state(!role.isEveryone);
      this.allow(this.policy.manageableRole(scope, role.position));
      await tx.deleteRole(roleId);
      await tx.shiftRoles(role.position + 1, -1);
      await tx.audit(scope.actor, {
        action: 'role.delete',
        targetType: 'role',
        targetId: roleId,
      });
    });
  }

  memberRole(
    actor: string,
    id: string,
    user: string,
    roleId: string,
    add: boolean,
  ) {
    return this.write(actor, id, 'MANAGE_ROLES', async (tx, scope) => {
      const role = this.found(
        (await tx.roles()).find((candidate) => candidate.id === roleId),
      );
      this.state(!role.isEveryone);
      this.allow(this.policy.manageableRole(scope, role.position));
      const target = this.found(await tx.target(user));
      if (target.status !== 'active') throw this.policy.failure('p1.not_found');
      this.checkMember(scope, user, target.roles);
      if ((await tx.hasMemberRole(user, roleId)) === add) return;
      await tx.setMemberRole(user, roleId, add);
      await tx.audit(scope.actor, {
        action: add ? 'member.role.add' : 'member.role.remove',
        targetType: 'member',
        targetId: user,
        details: { roleId },
      });
    });
  }

  members(actor: string, id: string, query: Query) {
    return this.read(actor, id, undefined, async (tx, scope) => {
      const limit =
        query.limit ?? this.settings.get('community.member.pageSize');
      const items = await tx.members(
        query.cursor ?? null,
        limit + 1,
        this.policy.hasPermission(scope.actorPermissions, 'TIMEOUT_MEMBERS'),
      );
      return page(items, limit, (item) => item.userId);
    });
  }

  bans(actor: string, id: string, query: Query) {
    return this.read(actor, id, 'BAN_MEMBERS', async (tx) => {
      const limit =
        query.limit ?? this.settings.get('community.member.pageSize');
      return page(
        await tx.bans(query.cursor ?? null, limit + 1),
        limit,
        (item) => item.userId,
      );
    });
  }

  moderate(
    actor: string,
    id: string,
    user: string,
    action: Moderation,
    minutes: number | null = null,
    operationId?: string,
  ) {
    return this.write(
      actor,
      id,
      moderationPermissions[action],
      async (tx, scope) => {
        if (operationId && !(await tx.recordModerationCommand(operationId)))
          return;
        this.state(user !== scope.ownerUserId);
        this.allow(user !== scope.actor);
        const target = await tx.target(user);
        if (action === 'ban') {
          this.checkMember(scope, user, target?.roles ?? []);
          if (target?.status === 'banned') return;
          await tx.ban(user, scope.actor);
        } else {
          const expected = action === 'unban' ? 'banned' : 'active';
          if (target?.status !== expected)
            throw this.policy.failure('p1.not_found');
          this.checkMember(scope, user, target.roles);
          if (action === 'timeout') {
            if (
              minutes !== null &&
              (minutes < 1 ||
                minutes >
                  this.settings.get('community.moderation.maxTimeoutMinutes'))
            )
              throw this.policy.failure('p1.invalid_request');
            if (minutes === null && target.timeoutUntil === null) return;
            await tx.timeout(user, minutes);
          } else await tx.deleteMember(user);
        }
        const auditAction =
          action === 'timeout'
            ? minutes === null
              ? 'member.timeout.clear'
              : 'member.timeout.set'
            : (`member.${action}` as const);
        await tx.audit(scope.actor, {
          action: auditAction,
          targetType: 'member',
          targetId: user,
          ...(minutes === null ? {} : { details: { minutes } }),
        });
      },
    );
  }

  private async spaceView(tx: ManagementSession, scope: Scope, space: Space) {
    const bits = this.found(await tx.actor(scope.actor, space.id)).permissions;
    return { ...space, permissions: this.policy.toPermissionString(bits) };
  }

  createSpace(actor: string, id: string, name: string) {
    return this.write(actor, id, 'MANAGE_SPACES', async (tx, scope) => {
      const spaces = await tx.spaces();
      this.state(
        spaces.length < this.settings.get('community.space.maxPerGroup'),
      );
      const space = await tx.insertSpace(
        name,
        (spaces.at(-1)?.position ?? -1) + 1,
      );
      await tx.audit(scope.actor, {
        action: 'space.create',
        targetType: 'space',
        targetId: space.id,
        details: { position: space.position },
      });
      return this.spaceView(tx, scope, space);
    });
  }

  updateSpace(
    actor: string,
    id: string,
    spaceId: string,
    input: { name?: string | undefined; position?: number | undefined },
  ) {
    return this.write(actor, id, 'MANAGE_SPACES', async (tx, scope) => {
      const spaces = await tx.spaces();
      const space = this.found(spaces.find((item) => item.id === spaceId));
      const name = input.name ?? space.name;
      if (input.name !== undefined) await tx.updateSpace(spaceId, name);
      if (input.position !== undefined) {
        this.state(input.position < spaces.length);
        const ids = spaces
          .filter((item) => item.id !== spaceId)
          .map((item) => item.id);
        ids.splice(input.position, 0, spaceId);
        await tx.reorderSpaces(ids);
      }
      const position = input.position ?? space.position;
      await tx.audit(scope.actor, {
        action: 'space.update',
        targetType: 'space',
        targetId: spaceId,
        details: { position },
      });
      return this.spaceView(tx, scope, { ...space, name, position });
    });
  }

  deleteSpace(actor: string, id: string, spaceId: string) {
    return this.write(actor, id, 'MANAGE_SPACES', async (tx, scope) => {
      const spaces = await tx.spaces();
      const space = this.found(spaces.find((item) => item.id === spaceId));
      this.state(space.kind === 'custom');
      await tx.deleteSpace(spaceId);
      await tx.reorderSpaces(
        spaces.filter((item) => item.id !== spaceId).map((item) => item.id),
      );
      await tx.audit(scope.actor, {
        action: 'space.delete',
        targetType: 'space',
        targetId: spaceId,
      });
    });
  }

  overwrites(actor: string, id: string, space: string) {
    return this.read(
      actor,
      id,
      'MANAGE_ROLES',
      async (tx) => ({ items: await tx.overwrites(space) }),
      space,
    );
  }

  overwrite(
    actor: string,
    id: string,
    space: string,
    targetType: Overwrite['targetType'],
    targetId: string,
    value?: Pick<Overwrite, 'allow' | 'deny'>,
  ) {
    return this.write(
      actor,
      id,
      'MANAGE_ROLES',
      async (tx, scope) => {
        if (targetType === 'role') {
          const role = this.found(
            (await tx.roles()).find((candidate) => candidate.id === targetId),
          );
          this.allow(this.policy.manageableRole(scope, role.position));
        } else {
          const target = this.found(await tx.target(targetId));
          if (target.status !== 'active')
            throw this.policy.failure('p1.not_found');
          this.checkMember(scope, targetId, target.roles);
        }
        if (value) {
          this.allow(
            this.policy.canGrant(
              scope,
              this.policy.parsePermissionString(value.allow) |
                this.policy.parsePermissionString(value.deny),
            ),
          );
          await tx.setOverwrite(space, { targetType, targetId, ...value });
        } else {
          const existing = this.found(
            (await tx.overwrites(space)).find(
              (item) =>
                item.targetType === targetType && item.targetId === targetId,
            ),
          );
          this.allow(
            this.policy.canGrant(
              scope,
              this.policy.parsePermissionString(existing.allow) |
                this.policy.parsePermissionString(existing.deny),
            ),
          );
          await tx.deleteOverwrite(space, targetType, targetId);
        }
        const after = this.found(
          await tx.actor(scope.actor, space),
        ).permissions;
        this.allow(scope.isOwner || (after & ~scope.actorPermissions) === 0n);
        await tx.audit(scope.actor, {
          action: value ? 'overwrite.set' : 'overwrite.delete',
          targetType: 'overwrite',
          targetId,
          details: value
            ? { spaceId: space, allow: value.allow, deny: value.deny }
            : { spaceId: space },
        });
      },
      space,
    );
  }

  tags(actor: string, id: string) {
    return this.read(actor, id, undefined, async (tx) => ({
      items: await tx.tags(),
    }));
  }

  createTag(
    actor: string,
    id: string,
    input: { name: string; selfAssignable?: boolean | undefined },
  ) {
    return this.write(actor, id, 'MANAGE_TAGS', async (tx, scope) => {
      this.state(
        (await tx.tags()).length <
          this.settings.get('community.tag.maxPerGroup'),
      );
      const tag = await tx.insertTag({
        name: input.name,
        selfAssignable: input.selfAssignable ?? false,
      });
      await tx.audit(scope.actor, {
        action: 'tag.create',
        targetType: 'tag',
        targetId: tag.id,
      });
      return tag;
    });
  }

  updateTag(
    actor: string,
    id: string,
    tagId: string,
    input: { name?: string | undefined; selfAssignable?: boolean | undefined },
  ) {
    return this.write(actor, id, 'MANAGE_TAGS', async (tx, scope) => {
      const current = this.found(
        (await tx.tags()).find((tag) => tag.id === tagId),
      );
      const tag = await tx.updateTag(tagId, {
        name: input.name ?? current.name,
        selfAssignable: input.selfAssignable ?? current.selfAssignable,
      });
      await tx.audit(scope.actor, {
        action: 'tag.update',
        targetType: 'tag',
        targetId: tagId,
      });
      return tag;
    });
  }

  deleteTag(actor: string, id: string, tagId: string) {
    return this.write(actor, id, 'MANAGE_TAGS', async (tx, scope) => {
      this.found((await tx.tags()).find((tag) => tag.id === tagId));
      await tx.deleteTag(tagId);
      await tx.audit(scope.actor, {
        action: 'tag.delete',
        targetType: 'tag',
        targetId: tagId,
      });
    });
  }

  memberTag(
    actor: string,
    id: string,
    user: string,
    tagId: string,
    add: boolean,
  ) {
    return this.write(actor, id, undefined, async (tx, scope) => {
      const tag = this.found(
        (await tx.tags()).find((item) => item.id === tagId),
      );
      if ((await tx.target(user))?.status !== 'active')
        throw this.policy.failure('p1.not_found');
      const self = scope.actor === user;
      this.allow(
        this.policy.hasPermission(scope.actorPermissions, 'MANAGE_TAGS') ||
          (self && tag.selfAssignable),
      );
      const tags = await tx.memberTags(user);
      if (tags.includes(tagId) === add) return;
      if (add)
        this.state(
          tags.length < this.settings.get('community.tag.maxPerMember'),
        );
      await tx.setMemberTag(user, tagId, add);
      if (!self)
        await tx.audit(scope.actor, {
          action: add ? 'member.tag.add' : 'member.tag.remove',
          targetType: 'member',
          targetId: user,
          details: { tagId },
        });
    });
  }

  badges(account: string) {
    return this.store.read(null, async (tx) => {
      this.found(await tx.account(account, false));
      return { items: await tx.badges(account) };
    });
  }

  platformBadge(actor: string, account: string, kind: BadgeKind, add: boolean) {
    return this.store.transaction(null, async (tx) => {
      this.state(this.found(await tx.account(account, true)).isPage);
      await tx.changeBadge(account, kind, actor, add);
    });
  }

  schoolBadge(
    actor: string,
    school: string,
    account: string,
    kind: BadgeKind,
    add: boolean,
  ) {
    return this.write(actor, school, 'GRANT_BADGES', async (tx, scope) => {
      const issuers: readonly string[] = badgeIssuers[kind];
      this.allow(scope.school && issuers.includes('school'));
      const pageAccount = this.found(await tx.account(account, true));
      this.state(pageAccount.isPage);
      this.allow(pageAccount.schoolId === school);
      if (await tx.changeBadge(account, kind, scope.actor, add)) {
        await tx.audit(scope.actor, {
          action: add ? 'badge.grant' : 'badge.revoke',
          targetType: 'badge',
          targetId: account,
        });
      }
    });
  }

  auditLog(actor: string, id: string, query: Query) {
    return this.read(actor, id, 'VIEW_AUDIT_LOG', async (tx) => {
      const limit =
        query.limit ?? this.settings.get('community.audit.pageSize');
      return page(
        await tx.auditLog(query.cursor ?? null, limit + 1),
        limit,
        (item) => item.id,
      );
    });
  }
}
