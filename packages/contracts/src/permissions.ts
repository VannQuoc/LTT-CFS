import { z } from 'zod';

// Chỉ thêm cờ vào cuối danh sách và giữ bit dấu (63) trống.
export const permissionFlags = Object.freeze([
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
] as const);

export type PermissionName = (typeof permissionFlags)[number];

export const permissionBit = Object.freeze(
  Object.fromEntries(
    permissionFlags.map((name, index) => [name, 1n << BigInt(index)]),
  ) as Record<PermissionName, bigint>,
);

function combine(names: readonly PermissionName[]): bigint {
  return names.reduce((bits, name) => bits | permissionBit[name], 0n);
}

export const permissionSets = Object.freeze({
  all: combine(permissionFlags),
  interaction: combine([
    'POST',
    'COMMENT',
    'REACT',
    'ATTACH_MEDIA',
    'POST_ANONYMOUS',
    'MENTION_EVERYONE',
    'CREATE_POLL',
  ]),
  schoolOnly: combine([
    'MODERATE_REPORTS',
    'SANCTION_USERS',
    'VIEW_ANONYMOUS_AUTHOR',
    'GRANT_BADGES',
    'POST_OFFICIAL_NEWS',
    'MANAGE_CAMPUS_DATA',
    'MODERATE_PLACES',
    'MANAGE_CHILD_GROUPS',
    'MANAGE_SCHOOL_SETTINGS',
  ]),
  inheritable: combine([
    'PIN_POSTS',
    'MANAGE_POSTS',
    'MANAGE_COMMENTS',
    'KICK_MEMBERS',
    'BAN_MEMBERS',
    'TIMEOUT_MEMBERS',
  ]),
});

export function hasPermission(perms: bigint, name: PermissionName): boolean {
  return (perms & permissionBit[name]) !== 0n;
}

export function toPermissionString(permissions: bigint): string {
  return permissions.toString(10);
}

const decimal = /^(0|[1-9]\d{0,18})$/u;

export const permissionsWire = z
  .string()
  .regex(decimal)
  .refine((value) => {
    if (!decimal.test(value)) return false;
    const bits = BigInt(value);
    return bits <= permissionSets.all && (bits & ~permissionSets.all) === 0n;
  });

export const permissionsFromWire = permissionsWire.transform((value) =>
  BigInt(value),
);

export function parsePermissionString(value: string): bigint {
  return permissionsFromWire.parse(value);
}
