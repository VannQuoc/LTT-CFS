import type { GroupType } from '../domain/group-type.js';

export type Group = {
  id: string;
  type: GroupType;
  name: string;
  schoolId: string;
  parentId: string | null;
  academicYear: string | null;
  ownerUserId: string | null;
  status: 'active' | 'archived';
  discoverability?: 'hidden' | 'discoverable' | null;
  joinPolicy?: 'open' | 'request_approval' | 'invite_only' | null;
};
export type GroupDiscovery = {
  [K in 'discoverability' | 'joinPolicy']-?: NonNullable<Group[K]>;
};
export type Membership = {
  status: 'active' | 'banned';
  roles: { id: string; name: string; position: number }[];
};
export type Space = {
  id: string;
  kind: string;
  name: string;
  position: number;
};
export type JoinRequestItem = { id: string; userId: string; createdAt: string };
export type JoinRequest = JoinRequestItem & {
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
};
export type InviteItem = {
  id: string;
  createdBy: string;
  uses: number;
  maxUses: number;
  expiresAt: string;
};
export type CreatedInvite = Pick<InviteItem, 'id' | 'expiresAt' | 'maxUses'> & {
  code: string;
};
export type Invite = Pick<InviteItem, 'id'> & { usable: boolean };
export type GroupPermission =
  | 'APPROVE_JOIN_REQUESTS'
  | 'INVITE_MEMBERS'
  | 'MANAGE_GROUP'
  | 'MANAGE_CHILD_GROUPS';

export type NewGroupRow = Pick<
  Group,
  'type' | 'parentId' | 'name' | 'academicYear' | 'ownerUserId'
> & {
  schoolId: string | null;
};

export interface GroupReader {
  permissions(
    actor: string,
    groupId: string,
    spaceId?: string,
  ): Promise<bigint | undefined>;
  hasPermission(
    actor: string,
    groupId: string,
    flag: GroupPermission,
  ): Promise<boolean>;
  findGroup(id: string): Promise<Group | undefined>;
  membership(groupId: string, userId: string): Promise<Membership | null>;
  spaces(groupId: string): Promise<readonly Space[]>;
  pendingRequests(
    groupId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<readonly JoinRequestItem[]>;
  activeInvites(groupId: string): Promise<readonly InviteItem[]>;
}

export interface GroupTransaction extends GroupReader {
  lockGroup(id: string): Promise<Group | undefined>;
  lockSchool(id: string): Promise<void>;
  insertGroup(input: NewGroupRow): Promise<Group>;
  setDiscovery(id: string, value: GroupDiscovery): Promise<Group>;
  addMember(groupId: string, userId: string): Promise<boolean>;
  removeMember(groupId: string, userId: string): Promise<void>;
  pending(groupId: string, userId: string): Promise<boolean>;
  addRequest(groupId: string, userId: string): Promise<void>;
  cancelRequest(groupId: string, userId: string): Promise<boolean>;
  rejectedSince(
    groupId: string,
    userId: string,
    since: Date,
    limit: number,
  ): Promise<number>;
  requestGroup(id: string): Promise<string | undefined>;
  lockRequest(id: string): Promise<JoinRequest | undefined>;
  decideRequest(
    id: string,
    status: 'approved' | 'rejected',
    actor: string,
  ): Promise<void>;
  addInvite(
    groupId: string,
    actor: string,
    maxUses: number,
    hours: number,
  ): Promise<CreatedInvite | undefined>;
  inviteGroup(code: string): Promise<string | undefined>;
  lockInvite(code: string): Promise<Invite | undefined>;
  inviteCreator(groupId: string, id: string): Promise<string | undefined>;
  revokeInvite(groupId: string, id: string): Promise<void>;
  consumeInvite(id: string): Promise<void>;
  transferOwner(groupId: string, userId: string): Promise<boolean>;
}

export interface GroupStore {
  read<T>(run: (reader: GroupReader) => Promise<T>): Promise<T>;
  transaction<T>(run: (tx: GroupTransaction) => Promise<T>): Promise<T>;
}
