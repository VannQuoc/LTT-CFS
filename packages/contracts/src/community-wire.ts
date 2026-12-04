import { z } from 'zod';
import { internal, postId } from './p1-wire.js';

export const handle = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9_.]{1,28}[a-z0-9])$/u)
  .refine((h) => !h.includes('..'));
export const accountType = z.enum([
  'personal',
  'school_page',
  'group_page',
  'confession_page',
]);
export const managerRole = z.enum(['owner', 'admin', 'editor']);
export const accountId = postId;
export const accountItem = z.strictObject({
  id: accountId,
  type: accountType,
  handle,
  displayName: z.string().min(1).max(100),
  bio: z.string().max(1000),
  schoolId: z.uuid().nullable(),
});
export const myAccount = accountItem
  .extend({
    handleChangedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .strict();
export const updateMyAccount = z
  .strictObject({
    handle: handle.optional(),
    displayName: z.string().trim().min(1).max(100).optional(),
    bio: z.string().max(1000).optional(),
    schoolId: z.uuid().nullable().optional(),
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined));
export const accountParams = z.strictObject({ id: accountId });
export const handleParams = z.strictObject({
  handle: z.string().min(1).max(64),
});
export const managerItem = z.strictObject({
  userId: z.uuid(),
  role: managerRole,
  addedAt: z.iso.datetime({ offset: true }),
});
export const managerList = z.strictObject({ items: z.array(managerItem) });
export const managerParams = z.strictObject({
  id: accountId,
  userId: z.uuid(),
});
const assignableRole = z.enum(['admin', 'editor']);
export const addManager = z.strictObject({
  userId: z.uuid(),
  role: assignableRole,
});
export const changeManagerRole = z.strictObject({ role: assignableRole });
export const transferOwnership = z.strictObject({ userId: z.uuid() });
export const newPageAccount = z.strictObject({
  type: z.enum(['school_page', 'group_page', 'confession_page']),
  handle,
  displayName: z.string().trim().min(1).max(100),
  bio: z.string().max(1000).default(''),
  schoolId: z.uuid().nullable().default(null),
  groupId: z.uuid().nullable().default(null),
  ownerUserId: z.uuid(),
});

export const communityRoutes = {
  myAccount: internal(
    'community',
    'GET',
    '/internal/v1/community/me/account',
    'OWN_SESSION',
  ),
  updateMyAccount: internal(
    'community',
    'PUT',
    '/internal/v1/community/me/account',
    'OWN_SESSION',
  ),
  accountByHandle: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/by-handle/:handle',
    'OWN_SESSION',
  ),
  managers: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/:id/managers',
    'OWN_SESSION',
  ),
  addManager: internal(
    'community',
    'POST',
    '/internal/v1/community/accounts/:id/managers',
    'OWN_SESSION',
  ),
  changeManagerRole: internal(
    'community',
    'PUT',
    '/internal/v1/community/accounts/:id/managers/:userId',
    'OWN_SESSION',
  ),
  removeManager: internal(
    'community',
    'DELETE',
    '/internal/v1/community/accounts/:id/managers/:userId',
    'OWN_SESSION',
  ),
  transferOwnership: internal(
    'community',
    'POST',
    '/internal/v1/community/accounts/:id/owner',
    'OWN_SESSION',
  ),
  createPageAccount: internal(
    'community',
    'POST',
    '/internal/v1/admin/community/accounts',
    'SYSTEM_ADMIN',
  ),
} as const;

export const communityPaths = {
  myAccount: '/api/community/me/account',
  accountByHandle: '/api/community/accounts/by-handle/:handle',
  managers: '/api/community/accounts/:id/managers',
  manager: '/api/community/accounts/:id/managers/:userId',
  transferOwnership: '/api/community/accounts/:id/owner',
  createPageAccount: '/api/admin/community/accounts',
} as const;
