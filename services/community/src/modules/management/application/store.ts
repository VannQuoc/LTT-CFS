import type { BadgeKind, Positions } from '../domain/policy.js';

export type Role = RoleState & { id: string; isEveryone: boolean };
export type Tag = TagState & { id: string };
export type Overwrite = {
  targetType: 'role' | 'member';
  targetId: string;
  allow: string;
  deny: string;
};
export type Member = {
  userId: string;
  roles: string[];
  tags: string[];
  timeoutUntil: string | null;
};
export type Badge = {
  kind: BadgeKind;
  issuer: 'platform' | 'school';
  grantedAt: string;
};
export type Space = {
  id: string;
  kind: string;
  name: string;
  position: number;
};
export type Query = { cursor?: string | undefined; limit?: number | undefined };
export type AuditAction =
  | 'owner_transferred_on_erasure'
  | 'role.create'
  | 'role.update'
  | 'role.delete'
  | 'role.reorder'
  | 'member.role.add'
  | 'member.role.remove'
  | 'overwrite.set'
  | 'overwrite.delete'
  | 'space.create'
  | 'space.update'
  | 'space.delete'
  | 'member.kick'
  | 'member.ban'
  | 'member.unban'
  | 'member.timeout.set'
  | 'member.timeout.clear'
  | 'tag.create'
  | 'tag.update'
  | 'tag.delete'
  | 'member.tag.add'
  | 'member.tag.remove'
  | 'badge.grant'
  | 'badge.revoke';
export type AuditEntry = {
  action: AuditAction;
  targetType: 'role' | 'member' | 'space' | 'overwrite' | 'tag' | 'badge';
  targetId: string;
  details?: Record<string, string | number>;
};
export type Audit = Required<AuditEntry> & {
  id: string;
  actorUserId: string;
  createdAt: string;
};
export type RoleState = {
  name: string;
  color: number | null;
  permissions: string;
  position: number;
};
export type TagState = { name: string; selfAssignable: boolean };
export type MemberState = {
  status: 'active' | 'banned';
  timeoutUntil: Date | null;
  roles: Positions;
};
export type ActorState = {
  member: MemberState | null;
  ownerUserId: string | null;
  school: boolean;
  permissions: bigint;
};

export interface ManagementSession {
  recordModerationCommand(id: string): Promise<boolean>;
  actor(user: string, space?: string): Promise<ActorState | undefined>;
  target(user: string): Promise<MemberState | null>;
  lockGroup(): Promise<'active' | 'archived' | undefined>;
  roles(): Promise<readonly Role[]>;
  insertRole(value: RoleState): Promise<Role>;
  updateRole(id: string, value: RoleState): Promise<Role>;
  shiftRoles(from: number, offset: number): Promise<void>;
  reorderRoles(ids: string[]): Promise<void>;
  deleteRole(id: string): Promise<void>;
  hasMemberRole(user: string, id: string): Promise<boolean>;
  setMemberRole(user: string, id: string, add: boolean): Promise<void>;
  members(
    cursor: string | null,
    size: number,
    showTimeout: boolean,
  ): Promise<readonly Member[]>;
  bans(
    cursor: string | null,
    size: number,
  ): Promise<readonly { userId: string }[]>;
  deleteMember(user: string): Promise<void>;
  ban(user: string, actor: string): Promise<void>;
  timeout(user: string, minutes: number | null): Promise<void>;
  spaces(): Promise<readonly Space[]>;
  insertSpace(name: string, position: number): Promise<Space>;
  updateSpace(id: string, name: string): Promise<void>;
  reorderSpaces(ids: string[]): Promise<void>;
  deleteSpace(id: string): Promise<void>;
  overwrites(space: string): Promise<readonly Overwrite[]>;
  setOverwrite(space: string, item: Overwrite): Promise<void>;
  deleteOverwrite(
    space: string,
    type: Overwrite['targetType'],
    id: string,
  ): Promise<boolean>;
  tags(): Promise<readonly Tag[]>;
  insertTag(value: TagState): Promise<Tag>;
  updateTag(id: string, value: TagState): Promise<Tag>;
  deleteTag(id: string): Promise<void>;
  memberTags(user: string): Promise<string[]>;
  setMemberTag(user: string, id: string, add: boolean): Promise<void>;
  account(
    id: string,
    lock: boolean,
  ): Promise<{ isPage: boolean; schoolId: string | null } | undefined>;
  badges(id: string): Promise<readonly Badge[]>;
  changeBadge(
    id: string,
    kind: BadgeKind,
    actor: string,
    add: boolean,
  ): Promise<boolean>;
  audit(actor: string, entry: AuditEntry): Promise<void>;
  auditLog(cursor: string | null, size: number): Promise<readonly Audit[]>;
}

export interface ManagementStore {
  read<T>(
    groupId: string | null,
    run: (session: ManagementSession) => Promise<T>,
  ): Promise<T>;
  transaction<T>(
    groupId: string | null,
    run: (session: ManagementSession) => Promise<T>,
  ): Promise<T>;
}
