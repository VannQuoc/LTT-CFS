import { z } from 'zod';
import { internal } from './p1-wire.js';
import { parsePermissionString, permissionsWire } from './permissions.js';

const uuidValue = z.uuid();
const name = z.string().trim().min(1).max(100);
const tagName = z.string().trim().min(1).max(50);
const color = z.int().min(0).max(0xffffff).nullable();
const position = z.int().min(0);
const dateTime = z.iso.datetime({ offset: true });
const changed = (value: object) =>
  Object.values(value).some((entry) => entry !== undefined);

export const roleItem = z.strictObject({
  id: uuidValue,
  name,
  color,
  position,
  permissions: permissionsWire,
  isEveryone: z.boolean(),
});
export const roleList = z.strictObject({ items: z.array(roleItem) });
export const newRole = z.strictObject({
  name,
  color: color.optional(),
  permissions: permissionsWire.optional(),
});
export const updateRole = newRole.partial().refine(changed);
export const reorderRoles = z.strictObject({
  roleIds: z
    .array(uuidValue.transform((id) => id.toLowerCase()))
    .min(1)
    .max(250)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const overwriteTarget = z.enum(['role', 'member']);
export const setOverwrite = z
  .strictObject({ allow: permissionsWire, deny: permissionsWire })
  .refine(
    ({ allow, deny }) =>
      permissionsWire.safeParse(allow).success &&
      permissionsWire.safeParse(deny).success &&
      (parsePermissionString(allow) & parsePermissionString(deny)) === 0n,
  );
export const overwriteItem = z.strictObject({
  targetType: overwriteTarget,
  targetId: z.uuid(),
  allow: permissionsWire,
  deny: permissionsWire,
});
export const overwriteList = z.strictObject({ items: z.array(overwriteItem) });
export const newSpace = z.strictObject({ name });
export const updateSpace = z
  .strictObject({ name: name.optional(), position: position.optional() })
  .refine(changed);
export const memberItem = z.strictObject({
  userId: z.uuid(),
  roles: z.array(uuidValue),
  tags: z.array(uuidValue),
  timeoutUntil: dateTime.nullable(),
});
export const memberPage = z.strictObject({
  items: z.array(memberItem),
  nextCursor: z.uuid().nullable(),
});
export const memberQuery = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z
    .union([
      z.int(),
      z
        .string()
        .regex(/^[0-9]+$/u)
        .transform(Number),
    ])
    .pipe(z.int().min(1).max(100))
    .optional(),
});
export const banItem = z.strictObject({ userId: z.uuid() });
export const banPage = z.strictObject({
  items: z.array(banItem),
  nextCursor: z.uuid().nullable(),
});
export const timeoutBody = z.strictObject({ minutes: z.int().min(1) });
export const tagItem = z.strictObject({
  id: uuidValue,
  name: tagName,
  selfAssignable: z.boolean(),
});
export const tagList = z.strictObject({ items: z.array(tagItem) });
export const newTag = z.strictObject({
  name: tagName,
  selfAssignable: z.boolean().optional(),
});
export const updateTag = newTag.partial().refine(changed);

export const badgeKind = z.enum([
  'official_school_page',
  'official_group_page',
  'official_confession_page',
]);
export const badgeItem = z.strictObject({
  kind: badgeKind,
  issuer: z.enum(['platform', 'school']),
  grantedAt: dateTime,
});
export const badgeList = z.strictObject({ items: z.array(badgeItem) });
export const auditAction = z.enum([
  'owner_transferred_on_erasure',
  'role.create',
  'role.update',
  'role.delete',
  'role.reorder',
  'member.role.add',
  'member.role.remove',
  'overwrite.set',
  'overwrite.delete',
  'space.create',
  'space.update',
  'space.delete',
  'member.kick',
  'member.ban',
  'member.unban',
  'member.timeout.set',
  'member.timeout.clear',
  'tag.create',
  'tag.update',
  'tag.delete',
  'member.tag.add',
  'member.tag.remove',
  'badge.grant',
  'badge.revoke',
]);
export const auditItem = z.strictObject({
  id: uuidValue,
  actorUserId: z.uuid(),
  action: auditAction,
  targetType: z.enum(['role', 'member', 'space', 'overwrite', 'tag', 'badge']),
  targetId: z.uuid(),
  details: z.record(
    z.string(),
    z.union([z.string(), z.number(), z.boolean(), z.null()]),
  ),
  createdAt: dateTime,
});
export const auditPage = z.strictObject({
  items: z.array(auditItem),
  nextCursor: uuidValue.nullable(),
});

const uuid = z.uuid().transform((id) => id.toLowerCase());
export const managementGroupParams = z.strictObject({ id: uuid });
export const roleParams = managementGroupParams.extend({ roleId: uuid });
export const memberParams = managementGroupParams.extend({ userId: uuid });
export const memberRoleParams = memberParams.extend({ roleId: uuid });
export const spaceParams = managementGroupParams.extend({
  spaceId: uuid,
});
export const overwriteParams = spaceParams.extend({
  targetType: overwriteTarget,
  targetId: uuid,
});
export const tagParams = managementGroupParams.extend({ tagId: uuid });
export const memberTagParams = memberParams.extend({ tagId: uuid });
export const schoolBadgeParams = managementGroupParams.extend({
  accountId: uuid,
  kind: badgeKind,
});
export const platformBadgeParams = managementGroupParams.extend({
  kind: badgeKind,
});

export const managementRoutes = {
  roles: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/roles',
    'OWN_SESSION',
  ),
  createRole: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/roles',
    'OWN_SESSION',
  ),
  updateRole: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/roles/:roleId',
    'OWN_SESSION',
  ),
  deleteRole: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/roles/:roleId',
    'OWN_SESSION',
  ),
  reorderRoles: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/role-order',
    'OWN_SESSION',
  ),
  addMemberRole: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/members/:userId/roles/:roleId',
    'OWN_SESSION',
  ),
  removeMemberRole: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/members/:userId/roles/:roleId',
    'OWN_SESSION',
  ),
  members: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/members',
    'OWN_SESSION',
  ),
  kickMember: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/members/:userId',
    'OWN_SESSION',
  ),
  banMember: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/bans/:userId',
    'OWN_SESSION',
  ),
  unbanMember: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/bans/:userId',
    'OWN_SESSION',
  ),
  bans: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/bans',
    'OWN_SESSION',
  ),
  setTimeout: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/members/:userId/timeout',
    'OWN_SESSION',
  ),
  clearTimeout: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/members/:userId/timeout',
    'OWN_SESSION',
  ),
  createSpace: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/spaces',
    'OWN_SESSION',
  ),
  updateSpace: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/spaces/:spaceId',
    'OWN_SESSION',
  ),
  deleteSpace: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/spaces/:spaceId',
    'OWN_SESSION',
  ),
  overwrites: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/spaces/:spaceId/overwrites',
    'OWN_SESSION',
  ),
  setOverwrite: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId',
    'OWN_SESSION',
  ),
  deleteOverwrite: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId',
    'OWN_SESSION',
  ),
  tags: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/tags',
    'OWN_SESSION',
  ),
  createTag: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/tags',
    'OWN_SESSION',
  ),
  updateTag: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/tags/:tagId',
    'OWN_SESSION',
  ),
  deleteTag: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/tags/:tagId',
    'OWN_SESSION',
  ),
  addMemberTag: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/members/:userId/tags/:tagId',
    'OWN_SESSION',
  ),
  removeMemberTag: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/members/:userId/tags/:tagId',
    'OWN_SESSION',
  ),
  badges: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/:id/badges',
    'OWN_SESSION',
  ),
  grantSchoolBadge: internal(
    'community',
    'PUT',
    '/internal/v1/community/groups/:id/badges/:accountId/:kind',
    'OWN_SESSION',
  ),
  revokeSchoolBadge: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/badges/:accountId/:kind',
    'OWN_SESSION',
  ),
  grantPlatformBadge: internal(
    'community',
    'PUT',
    '/internal/v1/admin/community/accounts/:id/badges/:kind',
    'SYSTEM_ADMIN',
  ),
  revokePlatformBadge: internal(
    'community',
    'DELETE',
    '/internal/v1/admin/community/accounts/:id/badges/:kind',
    'SYSTEM_ADMIN',
  ),
  auditLog: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/audit-log',
    'OWN_SESSION',
  ),
} as const;

export const managementPaths = {
  roles: '/api/community/groups/:id/roles',
  createRole: '/api/community/groups/:id/roles',
  updateRole: '/api/community/groups/:id/roles/:roleId',
  deleteRole: '/api/community/groups/:id/roles/:roleId',
  reorderRoles: '/api/community/groups/:id/role-order',
  addMemberRole: '/api/community/groups/:id/members/:userId/roles/:roleId',
  removeMemberRole: '/api/community/groups/:id/members/:userId/roles/:roleId',
  members: '/api/community/groups/:id/members',
  kickMember: '/api/community/groups/:id/members/:userId',
  banMember: '/api/community/groups/:id/bans/:userId',
  unbanMember: '/api/community/groups/:id/bans/:userId',
  bans: '/api/community/groups/:id/bans',
  setTimeout: '/api/community/groups/:id/members/:userId/timeout',
  clearTimeout: '/api/community/groups/:id/members/:userId/timeout',
  createSpace: '/api/community/groups/:id/spaces',
  updateSpace: '/api/community/groups/:id/spaces/:spaceId',
  deleteSpace: '/api/community/groups/:id/spaces/:spaceId',
  overwrites: '/api/community/groups/:id/spaces/:spaceId/overwrites',
  setOverwrite:
    '/api/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId',
  deleteOverwrite:
    '/api/community/groups/:id/spaces/:spaceId/overwrites/:targetType/:targetId',
  tags: '/api/community/groups/:id/tags',
  createTag: '/api/community/groups/:id/tags',
  updateTag: '/api/community/groups/:id/tags/:tagId',
  deleteTag: '/api/community/groups/:id/tags/:tagId',
  addMemberTag: '/api/community/groups/:id/members/:userId/tags/:tagId',
  removeMemberTag: '/api/community/groups/:id/members/:userId/tags/:tagId',
  badges: '/api/community/accounts/:id/badges',
  grantSchoolBadge: '/api/community/groups/:id/badges/:accountId/:kind',
  revokeSchoolBadge: '/api/community/groups/:id/badges/:accountId/:kind',
  grantPlatformBadge: '/api/admin/community/accounts/:id/badges/:kind',
  revokePlatformBadge: '/api/admin/community/accounts/:id/badges/:kind',
  auditLog: '/api/community/groups/:id/audit-log',
} as const;
