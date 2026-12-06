export type Hierarchy = {
  isOwner: boolean;
  actorPermissions: bigint;
  actorHighest: number;
};
export type Positions = readonly { position: number }[];

export type ManagementPermission =
  | 'ADMINISTRATOR'
  | 'BAN_MEMBERS'
  | 'GRANT_BADGES'
  | 'KICK_MEMBERS'
  | 'MANAGE_ROLES'
  | 'MANAGE_SPACES'
  | 'MANAGE_TAGS'
  | 'TIMEOUT_MEMBERS'
  | 'VIEW_AUDIT_LOG';

export type FailureCode =
  'p1.conflict' | 'p1.forbidden' | 'p1.invalid_request' | 'p1.not_found';

export interface ManagementPolicy {
  failure(code: FailureCode): Error;
  hasPermission(bits: bigint, flag: ManagementPermission): boolean;
  parsePermissionString(value: string): bigint;
  toPermissionString(value: bigint): string;
  highestPosition(roles: Positions): number;
  canGrant(actor: Hierarchy, permissions: bigint): boolean;
  manageableRole(actor: Hierarchy, position: number): boolean;
  outranksMember(actor: Hierarchy, roles: Positions): boolean;
}

export const badgeIssuers = {
  official_school_page: ['platform'],
  official_group_page: ['platform', 'school'],
  official_confession_page: ['platform'],
} as const;

export type BadgeKind = keyof typeof badgeIssuers;
