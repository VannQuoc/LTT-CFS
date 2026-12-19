import { z } from 'zod';
import { academicFields } from './academic-wire.js';
import {
  managementPaths,
  managementRoutes,
} from './community-management-wire.js';
import { internal, postId } from './p1-wire.js';
import { profileMedia } from './media-wire.js';
import { permissionFlags, permissionsWire } from './permissions.js';
import { groupDiscoverySettings } from './search-wire.js';
import { messagingPeersRoute } from './messaging-wire.js';
import { realtimePresenceRoute } from './realtime-wire.js';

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
export const profileVisibility = z.enum(['public', 'school', 'followers']);
export const socialLinksVisibility = z.enum(['public', 'signed_in', 'self']);
export const socialPlatform = z.enum([
  'facebook',
  'instagram',
  'threads',
  'tiktok',
  'locket',
  'zalo',
  'telegram',
  'x',
  'youtube',
  'discord',
  'github',
  'spotify',
  'website',
]);
export const profileSocialLink = z.strictObject({
  platform: socialPlatform,
  url: z.string().max(2048).url(),
  visible: z.boolean(),
});
export const profileSocialLinks = z.array(profileSocialLink).max(30);
export const accountItem = z.strictObject({
  id: accountId,
  type: accountType,
  handle,
  displayName: z.string().min(1).max(100),
  bio: z.string().max(1000),
  schoolId: z.uuid().nullable(),
});
export const profileItem = accountItem.extend({
  ...academicFields,
  socialLinks: profileSocialLinks.optional(),
  ...profileMedia.shape,
});
export const profilePostTarget = z.strictObject({
  accountId,
  ownerId: z.uuid().nullable(),
});
export const profilePostTargetQuery = z.union([
  z.strictObject({ handle, viewerId: z.uuid() }),
  z.strictObject({ id: accountId }),
]);
export const myAccount = accountItem
  .extend({
    ...academicFields,
    handleChangedAt: z.iso.datetime({ offset: true }).nullable(),
    socialLinks: profileSocialLinks.optional(),
    ...profileMedia.shape,
  })
  .strict();
export const updateMyAccount = z
  .strictObject({
    handle: handle.optional(),
    displayName: z.string().trim().min(1).max(100).optional(),
    bio: z.string().max(1000).optional(),
    schoolId: z.uuid().nullable().optional(),
    socialLinks: profileSocialLinks.optional(),
    ...profileMedia.shape,
  })
  .refine((input) => Object.values(input).some((value) => value !== undefined));
export const accountParams = z.strictObject({ id: accountId });
export const followStatus = z.enum(['none', 'pending', 'active']);
export const friendStatus = z.enum(['none', 'outgoing', 'incoming', 'friends']);
export const relationItem = z.strictObject({
  accountId,
  following: followStatus,
  followsMe: z.boolean(),
  friend: friendStatus,
  blocked: z.boolean(),
  muted: z.boolean(),
});
export const relationQuery = z.strictObject({
  accounts: z
    .string()
    .max(3699)
    .transform((value) => value.split(','))
    .pipe(
      z
        .array(accountId.transform((id) => id.toLowerCase()))
        .min(1)
        .max(100),
    )
    .refine((ids) => new Set(ids).size === ids.length),
});
export const relationList = z.strictObject({ items: z.array(relationItem) });
export const followResult = z.strictObject({
  status: z.enum(['active', 'pending']),
});
export const friendResult = z.strictObject({
  status: z.enum(['outgoing', 'friends']),
});
export const accountSummary = accountItem.pick({
  id: true,
  type: true,
  handle: true,
  displayName: true,
});
const relationCursor = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);
export const accountPage = z.strictObject({
  items: z.array(accountSummary),
  nextCursor: relationCursor.nullable(),
});
export const relationPageQuery = z.strictObject({
  cursor: relationCursor.optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,2}$/u)
    .transform(Number)
    .pipe(z.int().min(1).max(100))
    .optional(),
});
export const accountCounts = z.strictObject({
  followers: z.int().min(0),
  following: z.int().min(0),
});
export const relationUserParams = z.strictObject({ userId: z.uuid() });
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

export const groupId = postId;
export const groupType = z.enum(['school', 'grade', 'class', 'club', 'custom']);
export const myMembershipsQuery = z.strictObject({
  after: z.uuid().optional(),
});
export const myMembershipsResult = z.strictObject({
  items: z.array(
    z.strictObject({
      id: z.uuid(),
      type: groupType,
      name: z.string(),
      roleNames: z.array(z.string()),
      canPost: z.boolean(),
      canPostAnonymously: z.boolean(),
    }),
  ),
  nextCursor: z.uuid().nullable(),
});
const managementCursor = z.string().refine((value) => {
  const [kind, id, extra] = value.split(':');
  return (
    (kind === 'account' || kind === 'group') &&
    extra === undefined &&
    z.uuid().safeParse(id).success
  );
});
export const myManagementScopesQuery = z.strictObject({
  after: managementCursor.optional(),
});
const managementGroupItem = z.strictObject({
  id: z.uuid(),
  type: groupType,
  name: z.string(),
  flags: z.array(z.enum(permissionFlags)),
});
export const myManagementScopesResult = z.strictObject({
  schools: z.array(managementGroupItem),
  groups: z.array(managementGroupItem),
  accounts: z.array(
    z.strictObject({
      id: z.uuid(),
      type: accountType,
      name: z.string(),
      role: managerRole,
    }),
  ),
  nextCursor: managementCursor.nullable(),
});
export const campusReviewerNamesBatchSize = 500;
export const campusReviewerNamesInput = z.strictObject({
  schoolId: z.uuid(),
  userIds: z.array(z.uuid()).min(1).max(campusReviewerNamesBatchSize),
});
export const campusReviewerNamesResult = z.strictObject({
  names: z.array(
    z.strictObject({
      userId: z.uuid(),
      displayName: z.string().min(1).max(100),
    }),
  ),
});
export const permissionString = permissionsWire;
const groupName = z.string().trim().min(1).max(100);
const academicYear = z.string().regex(/^[0-9]{4}-[0-9]{4}$/u);
const dateTime = z.iso.datetime({ offset: true });

export const groupItem = z
  .strictObject({
    id: groupId,
    type: groupType,
    name: groupName,
    schoolId: groupId,
    parentId: groupId.nullable(),
    academicYear: academicYear.nullable(),
    status: z.enum(['active', 'archived']),
    membership: z
      .strictObject({
        status: z.enum(['active', 'banned']),
        roles: z.array(
          z.strictObject({ id: postId, name: z.string(), position: z.int() }),
        ),
      })
      .nullable(),
    permissions: permissionString,
  })
  .extend(groupDiscoverySettings.partial().shape);
export const spaceItem = z.strictObject({
  id: postId,
  kind: z.string(),
  name: z.string(),
  position: z.int(),
  permissions: permissionString,
});
export const spaceList = z.strictObject({ items: z.array(spaceItem) });
export const newGroup = z
  .strictObject({
    type: z.enum(['grade', 'class', 'club', 'custom']),
    parentId: groupId,
    name: groupName,
    academicYear: academicYear.nullable().default(null),
    ownerUserId: z.uuid().optional(),
  })
  .refine(
    ({ type, academicYear }) =>
      academicYear === null ||
      (type === 'class' &&
        Number(academicYear.slice(5)) === Number(academicYear.slice(0, 4)) + 1),
  );
export const newSchool = z.strictObject({
  name: groupName,
  ownerUserId: z.uuid().nullable().default(null),
});
export const joinResult = z.strictObject({
  status: z.enum(['member', 'pending']),
});
export const joinRequestItem = z.strictObject({
  id: postId,
  userId: z.uuid(),
  createdAt: dateTime,
});
export const joinRequestPage = z.strictObject({
  items: z.array(joinRequestItem),
  nextCursor: postId.nullable(),
});
export const joinRequestQuery = z.strictObject({
  cursor: postId.optional(),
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
export const newInvite = z.strictObject({
  maxUses: z.int().min(1).optional(),
  expiresInHours: z.int().min(1).optional(),
});
export const inviteCode = z.string().regex(/^[a-km-np-z2-9]{12}$/u);
export const createdInvite = z.strictObject({
  id: postId,
  code: inviteCode,
  expiresAt: dateTime,
  maxUses: z.int().min(1),
});
export const inviteItem = z.strictObject({
  id: postId,
  createdBy: z.uuid(),
  uses: z.int().min(0),
  maxUses: z.int().min(1),
  expiresAt: dateTime,
});
export const inviteList = z.strictObject({ items: z.array(inviteItem) });
export const inviteCodeParams = z.strictObject({
  code: z.string().min(1).max(64),
});
export const transferGroupOwner = z.strictObject({ userId: z.uuid() });
export const groupParams = z.strictObject({ id: groupId });
export const joinRequestParams = z.strictObject({ id: postId });
export const inviteParams = z.strictObject({ id: groupId, inviteId: postId });

export * from './community-management-wire.js';

export const permissionQuery = z.strictObject({
  userId: z.uuid(),
  groupId,
  spaceId: z.uuid().optional(),
  includeScope: z.literal('true').optional(),
  requireActive: z.literal('true').optional(),
});
export const permissionResult = z.strictObject({
  permissions: permissionsWire,
  member: z.boolean(),
  scope: z
    .strictObject({ type: groupType, schoolId: z.uuid().nullable() })
    .optional(),
});
export const managerPermissionQuery = z.strictObject({
  userId: z.uuid(),
  accountId: z.uuid(),
});
export const managerPermissionResult = z.strictObject({
  manager: z
    .strictObject({
      role: managerRole,
      displayName: z.string().min(1).max(100),
    })
    .nullable(),
});

export const audienceQuery = z.strictObject({
  userId: z.uuid(),
  includeDetails: z.literal('true').optional(),
});
export const maxAudienceKeys = 5000;
export const audienceKeys = z.strictObject({
  keys: z
    .array(
      z
        .string()
        .regex(
          /^(public|school:[0-9a-f-]{36}|group:[0-9a-f-]{36}:(public|members)|followers:[0-9a-f-]{36})$/u,
        ),
    )
    .max(maxAudienceKeys),
});
export const audienceDetails = audienceKeys.extend({
  followingAccountIds: z.array(z.uuid()).optional(),
  followingUserIds: z.array(z.uuid()).optional(),
  mutedAccountIds: z.array(z.uuid()).optional(),
  revision: z.number().int().nonnegative(),
  blockedUserIds: z.array(z.uuid()),
  spaces: z.array(z.uuid()),
  accountId: z.uuid().nullable(),
});

export const mentionLookupBatchSize = 500;
export const mentionLookupQuery = z.strictObject({
  viewerId: z.uuid().optional(),
  entries: z
    .array(
      z.strictObject({
        key: z.int().nonnegative(),
        actorId: z.uuid(),
        target: z.union([
          z.strictObject({
            handle: z.string().regex(/^[a-z0-9][a-z0-9_.]{1,28}[a-z0-9]$/u),
          }),
          z.strictObject({ accountId: z.uuid() }),
        ]),
      }),
    )
    .min(1)
    .max(mentionLookupBatchSize),
});
export const mentionLookupResult = z
  .array(
    z.strictObject({
      key: z.int().nonnegative(),
      id: z.uuid(),
      userId: z.uuid(),
      handle: z.string(),
      displayName: z.string(),
    }),
  )
  .max(mentionLookupBatchSize);

export const communityRoutes = {
  realtimePresence: realtimePresenceRoute,
  messagingPeers: messagingPeersRoute,
  searchAccounts: internal(
    'community',
    'GET',
    '/internal/v1/community/search/accounts',
    'OWN_SESSION',
  ),
  searchGroups: internal(
    'community',
    'GET',
    '/internal/v1/community/search/groups',
    'OWN_SESSION',
  ),
  discoverGroups: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/discover',
    'OWN_SESSION',
  ),
  mentionLookup: {
    ...internal(
      'community',
      'POST',
      '/internal/v1/community/mentions/lookup',
      'SERVICE',
    ),
    callers: ['content'],
  },
  notificationRecipient: {
    ...internal(
      'community',
      'GET',
      '/internal/v1/community/notification-recipient',
      'SERVICE',
    ),
    callers: ['notification', 'content'],
  },
  moderationCommand: {
    ...internal(
      'community',
      'POST',
      '/internal/v1/community/moderation/command',
      'SERVICE',
    ),
    callers: ['moderation'],
  },
  permissionCheck: {
    ...internal(
      'community',
      'GET',
      '/internal/v1/community/permissions',
      'SERVICE',
    ),
    callers: ['gateway', 'content', 'settings', 'moderation', 'campus'],
  },
  managerPermission: internal(
    'community',
    'GET',
    '/internal/v1/community/manager-permission',
    'SERVICE',
  ),
  audienceKeys: internal(
    'community',
    'GET',
    '/internal/v1/community/audience-keys',
    'SERVICE',
  ),
  follow: internal(
    'community',
    'PUT',
    '/internal/v1/community/accounts/:id/follow',
    'OWN_SESSION',
  ),
  unfollow: internal(
    'community',
    'DELETE',
    '/internal/v1/community/accounts/:id/follow',
    'OWN_SESSION',
  ),
  followers: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/:id/followers',
    'OWN_SESSION',
  ),
  following: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/:id/following',
    'OWN_SESSION',
  ),
  accountCounts: internal(
    'community',
    'GET',
    '/internal/v1/community/accounts/:id/counts',
    'OWN_SESSION',
  ),
  followRequests: internal(
    'community',
    'GET',
    '/internal/v1/community/me/follow-requests',
    'OWN_SESSION',
  ),
  approveFollowRequest: internal(
    'community',
    'POST',
    '/internal/v1/community/me/follow-requests/:userId/approve',
    'OWN_SESSION',
  ),
  rejectFollowRequest: internal(
    'community',
    'DELETE',
    '/internal/v1/community/me/follow-requests/:userId',
    'OWN_SESSION',
  ),
  removeFollower: internal(
    'community',
    'DELETE',
    '/internal/v1/community/me/followers/:userId',
    'OWN_SESSION',
  ),
  friend: internal(
    'community',
    'PUT',
    '/internal/v1/community/accounts/:id/friend',
    'OWN_SESSION',
  ),
  unfriend: internal(
    'community',
    'DELETE',
    '/internal/v1/community/accounts/:id/friend',
    'OWN_SESSION',
  ),
  friendRequests: internal(
    'community',
    'GET',
    '/internal/v1/community/me/friend-requests',
    'OWN_SESSION',
  ),
  friends: internal(
    'community',
    'GET',
    '/internal/v1/community/me/friends',
    'OWN_SESSION',
  ),
  block: internal(
    'community',
    'PUT',
    '/internal/v1/community/accounts/:id/block',
    'OWN_SESSION',
  ),
  unblock: internal(
    'community',
    'DELETE',
    '/internal/v1/community/accounts/:id/block',
    'OWN_SESSION',
  ),
  blocks: internal(
    'community',
    'GET',
    '/internal/v1/community/me/blocks',
    'OWN_SESSION',
  ),
  mute: internal(
    'community',
    'PUT',
    '/internal/v1/community/accounts/:id/mute',
    'OWN_SESSION',
  ),
  unmute: internal(
    'community',
    'DELETE',
    '/internal/v1/community/accounts/:id/mute',
    'OWN_SESSION',
  ),
  mutes: internal(
    'community',
    'GET',
    '/internal/v1/community/me/mutes',
    'OWN_SESSION',
  ),
  relations: internal(
    'community',
    'GET',
    '/internal/v1/community/relations',
    'OWN_SESSION',
  ),
  ...managementRoutes,
  myMemberships: internal(
    'community',
    'GET',
    '/internal/v1/community/me/memberships',
    'OWN_SESSION',
  ),
  myManagementScopes: internal(
    'community',
    'GET',
    '/internal/v1/community/me/management-scopes',
    'OWN_SESSION',
  ),
  campusReviewerNames: {
    ...internal(
      'community',
      'POST',
      '/internal/v1/community/campus/reviewer-names',
      'SERVICE',
    ),
    callers: ['campus'],
  },
  createSchool: internal(
    'community',
    'POST',
    '/internal/v1/admin/community/schools',
    'SYSTEM_ADMIN',
  ),
  createGroup: internal(
    'community',
    'POST',
    '/internal/v1/community/groups',
    'OWN_SESSION',
  ),
  groupDiscovery: {
    ...internal(
      'community',
      'PATCH',
      '/internal/v1/community/groups/:id/discovery',
      'OWN_SESSION',
    ),
    permission: 'MANAGE_GROUP',
  },
  group: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id',
    'OWN_SESSION',
  ),
  groupSpaces: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/spaces',
    'OWN_SESSION',
  ),
  joinGroup: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/join',
    'OWN_SESSION',
  ),
  leaveGroup: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/membership',
    'OWN_SESSION',
  ),
  cancelJoinRequest: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/join-request',
    'OWN_SESSION',
  ),
  joinRequests: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/join-requests',
    'OWN_SESSION',
  ),
  approveJoinRequest: internal(
    'community',
    'POST',
    '/internal/v1/community/join-requests/:id/approve',
    'OWN_SESSION',
  ),
  rejectJoinRequest: internal(
    'community',
    'POST',
    '/internal/v1/community/join-requests/:id/reject',
    'OWN_SESSION',
  ),
  createInvite: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/invites',
    'OWN_SESSION',
  ),
  invites: internal(
    'community',
    'GET',
    '/internal/v1/community/groups/:id/invites',
    'OWN_SESSION',
  ),
  revokeInvite: internal(
    'community',
    'DELETE',
    '/internal/v1/community/groups/:id/invites/:inviteId',
    'OWN_SESSION',
  ),
  acceptInvite: internal(
    'community',
    'POST',
    '/internal/v1/community/invites/:code/accept',
    'OWN_SESSION',
  ),
  transferGroupOwner: internal(
    'community',
    'POST',
    '/internal/v1/community/groups/:id/owner',
    'OWN_SESSION',
  ),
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
  profilePostTarget: {
    ...internal(
      'community',
      'GET',
      '/internal/v1/community/profile-post-target',
      'SERVICE',
    ),
    callers: ['content'],
  },
  issueGuestShare: internal(
    'community',
    'POST',
    '/internal/v1/community/guest-shares',
    'OWN_SESSION',
  ),
  revokeGuestShare: internal(
    'community',
    'DELETE',
    '/internal/v1/community/guest-shares/:token',
    'OWN_SESSION',
  ),
  resolveGuestShare: {
    ...internal(
      'community',
      'GET',
      '/internal/v1/community/guest-shares/:token',
      'PUBLIC',
    ),
    callers: ['gateway'],
  },
  guestProfilePreview: {
    ...internal(
      'community',
      'GET',
      '/internal/v1/community/guest-profiles/:id',
      'SERVICE',
    ),
    callers: ['gateway'],
  },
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
  searchAccounts: '/api/community/search/accounts',
  searchGroups: '/api/community/search/groups',
  discoverGroups: '/api/community/groups/discover',
  groupDiscovery: '/api/community/groups/:id/discovery',
  follow: '/api/community/accounts/:id/follow',
  unfollow: '/api/community/accounts/:id/follow',
  followers: '/api/community/accounts/:id/followers',
  following: '/api/community/accounts/:id/following',
  accountCounts: '/api/community/accounts/:id/counts',
  followRequests: '/api/community/me/follow-requests',
  approveFollowRequest: '/api/community/me/follow-requests/:userId/approve',
  rejectFollowRequest: '/api/community/me/follow-requests/:userId',
  removeFollower: '/api/community/me/followers/:userId',
  friend: '/api/community/accounts/:id/friend',
  unfriend: '/api/community/accounts/:id/friend',
  friendRequests: '/api/community/me/friend-requests',
  friends: '/api/community/me/friends',
  block: '/api/community/accounts/:id/block',
  unblock: '/api/community/accounts/:id/block',
  blocks: '/api/community/me/blocks',
  mute: '/api/community/accounts/:id/mute',
  unmute: '/api/community/accounts/:id/mute',
  mutes: '/api/community/me/mutes',
  relations: '/api/community/relations',
  ...managementPaths,
  createSchool: '/api/admin/community/schools',
  createGroup: '/api/community/groups',
  group: '/api/community/groups/:id',
  groupSpaces: '/api/community/groups/:id/spaces',
  joinGroup: '/api/community/groups/:id/join',
  leaveGroup: '/api/community/groups/:id/membership',
  myMemberships: '/api/community/me/memberships',
  myManagementScopes: '/api/community/me/management-scopes',
  cancelJoinRequest: '/api/community/groups/:id/join-request',
  joinRequests: '/api/community/groups/:id/join-requests',
  approveJoinRequest: '/api/community/join-requests/:id/approve',
  rejectJoinRequest: '/api/community/join-requests/:id/reject',
  createInvite: '/api/community/groups/:id/invites',
  invites: '/api/community/groups/:id/invites',
  revokeInvite: '/api/community/groups/:id/invites/:inviteId',
  acceptInvite: '/api/community/invites/:code/accept',
  transferGroupOwner: '/api/community/groups/:id/owner',
  myAccount: '/api/community/me/account',
  updateMyAccount: '/api/community/me/account',
  accountByHandle: '/api/community/accounts/by-handle/:handle',
  issueGuestShare: '/api/community/guest-shares',
  revokeGuestShare: '/api/community/guest-shares/:token',
  resolveGuestShare: '/api/community/guest-shares/:token',
  managers: '/api/community/accounts/:id/managers',
  addManager: '/api/community/accounts/:id/managers',
  manager: '/api/community/accounts/:id/managers/:userId',
  changeManagerRole: '/api/community/accounts/:id/managers/:userId',
  removeManager: '/api/community/accounts/:id/managers/:userId',
  transferOwnership: '/api/community/accounts/:id/owner',
  createPageAccount: '/api/admin/community/accounts',
} as const;
