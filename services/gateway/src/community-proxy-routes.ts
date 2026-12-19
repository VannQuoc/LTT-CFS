import * as wire from '@ltt/contracts';
import type { FastifyRequest } from '@ltt/service-kit';
import { z } from 'zod';
import type { ExposeRoute } from './p1-proxy-routes.js';
import type { createInternalHttp } from './internal-http.js';

const { communityPaths: paths, communityRoutes: routes } = wire;
const empty = z.strictObject({});
const noBody = z.undefined();

type Params = Readonly<Record<string, string>>;
type Query = Readonly<
  Record<string, string | number | readonly string[] | undefined>
>;
type PublicRouteKey = Exclude<
  {
    [K in keyof typeof routes]: (typeof routes)[K]['permission'] extends
      'OWN_SESSION' | 'SYSTEM_ADMIN' | 'MANAGE_GROUP'
      ? K
      : never;
  }[keyof typeof routes],
  'issueGuestShare' | 'revokeGuestShare'
>;

type ProxyRoute = {
  path: string;
  params: z.ZodType<Params>;
  body?: z.ZodType<object>;
  query?: z.ZodType<Query>;
  response: z.ZodType;
  status?: 201 | 204;
  spacePermission?: { flag: 'MANAGE_ROLES'; spaceParam: 'spaceId' };
};

const proxyRoutes = {
  myMemberships: {
    path: paths.myMemberships,
    params: empty,
    query: wire.myMembershipsQuery,
    response: wire.myMembershipsResult,
  },
  myManagementScopes: {
    path: paths.myManagementScopes,
    params: empty,
    query: wire.myManagementScopesQuery,
    response: wire.myManagementScopesResult,
  },
  searchAccounts: {
    path: paths.searchAccounts,
    params: empty,
    query: wire.searchQuery,
    response: wire.accountSearchResults,
  },
  searchGroups: {
    path: paths.searchGroups,
    params: empty,
    query: wire.searchQuery,
    response: wire.groupSearchResults,
  },
  discoverGroups: {
    path: paths.discoverGroups,
    params: empty,
    query: wire.discoverGroupsQuery,
    response: wire.groupSearchResults,
  },
  groupDiscovery: {
    path: paths.groupDiscovery,
    params: wire.groupParams,
    body: wire.groupDiscoverySettings,
    response: wire.groupItem,
  },
  myAccount: { path: paths.myAccount, params: empty, response: wire.myAccount },
  updateMyAccount: {
    path: paths.updateMyAccount,
    params: empty,
    body: wire.updateMyAccount,
    response: wire.myAccount,
  },
  accountByHandle: {
    path: paths.accountByHandle,
    params: wire.handleParams,
    response: wire.profileItem,
  },
  managers: {
    path: paths.managers,
    params: wire.accountParams,
    response: wire.managerList,
  },
  addManager: {
    path: paths.addManager,
    params: wire.accountParams,
    body: wire.addManager,
    response: empty,
    status: 204,
  },
  changeManagerRole: {
    path: paths.changeManagerRole,
    params: wire.managerParams,
    body: wire.changeManagerRole,
    response: empty,
    status: 204,
  },
  removeManager: {
    path: paths.removeManager,
    params: wire.managerParams,
    response: empty,
    status: 204,
  },
  transferOwnership: {
    path: paths.transferOwnership,
    params: wire.accountParams,
    body: wire.transferOwnership,
    response: empty,
    status: 204,
  },
  createPageAccount: {
    path: paths.createPageAccount,
    params: empty,
    body: wire.newPageAccount,
    response: wire.accountItem,
    status: 201,
  },

  createSchool: {
    path: paths.createSchool,
    params: empty,
    body: wire.newSchool,
    response: wire.groupItem,
    status: 201,
  },
  createGroup: {
    path: paths.createGroup,
    params: empty,
    body: wire.newGroup,
    response: wire.groupItem,
    status: 201,
  },
  group: {
    path: paths.group,
    params: wire.groupParams,
    response: wire.groupItem,
  },
  groupSpaces: {
    path: paths.groupSpaces,
    params: wire.groupParams,
    response: wire.spaceList,
  },
  joinGroup: {
    path: paths.joinGroup,
    params: wire.groupParams,
    response: wire.joinResult,
  },
  leaveGroup: {
    path: paths.leaveGroup,
    params: wire.groupParams,
    response: empty,
    status: 204,
  },
  cancelJoinRequest: {
    path: paths.cancelJoinRequest,
    params: wire.groupParams,
    response: empty,
    status: 204,
  },
  joinRequests: {
    path: paths.joinRequests,
    params: wire.groupParams,
    query: wire.joinRequestQuery,
    response: wire.joinRequestPage,
  },
  approveJoinRequest: {
    path: paths.approveJoinRequest,
    params: wire.joinRequestParams,
    response: empty,
    status: 204,
  },
  rejectJoinRequest: {
    path: paths.rejectJoinRequest,
    params: wire.joinRequestParams,
    response: empty,
    status: 204,
  },
  createInvite: {
    path: paths.createInvite,
    params: wire.groupParams,
    body: wire.newInvite,
    response: wire.createdInvite,
    status: 201,
  },
  invites: {
    path: paths.invites,
    params: wire.groupParams,
    response: wire.inviteList,
  },
  revokeInvite: {
    path: paths.revokeInvite,
    params: wire.inviteParams,
    response: empty,
    status: 204,
  },
  acceptInvite: {
    path: paths.acceptInvite,
    params: wire.inviteCodeParams,
    response: wire.joinResult,
  },
  transferGroupOwner: {
    path: paths.transferGroupOwner,
    params: wire.groupParams,
    body: wire.transferGroupOwner,
    response: empty,
    status: 204,
  },

  roles: {
    path: paths.roles,
    params: wire.managementGroupParams,
    response: wire.roleList,
  },
  createRole: {
    path: paths.createRole,
    params: wire.managementGroupParams,
    body: wire.newRole,
    response: wire.roleItem,
    status: 201,
  },
  updateRole: {
    path: paths.updateRole,
    params: wire.roleParams,
    body: wire.updateRole,
    response: wire.roleItem,
  },
  deleteRole: {
    path: paths.deleteRole,
    params: wire.roleParams,
    response: empty,
    status: 204,
  },
  reorderRoles: {
    path: paths.reorderRoles,
    params: wire.managementGroupParams,
    body: wire.reorderRoles,
    response: empty,
    status: 204,
  },
  addMemberRole: {
    path: paths.addMemberRole,
    params: wire.memberRoleParams,
    response: empty,
    status: 204,
  },
  removeMemberRole: {
    path: paths.removeMemberRole,
    params: wire.memberRoleParams,
    response: empty,
    status: 204,
  },
  members: {
    path: paths.members,
    params: wire.managementGroupParams,
    query: wire.memberQuery,
    response: wire.memberPage,
  },
  kickMember: {
    path: paths.kickMember,
    params: wire.memberParams,
    response: empty,
    status: 204,
  },
  banMember: {
    path: paths.banMember,
    params: wire.memberParams,
    response: empty,
    status: 204,
  },
  unbanMember: {
    path: paths.unbanMember,
    params: wire.memberParams,
    response: empty,
    status: 204,
  },
  bans: {
    path: paths.bans,
    params: wire.managementGroupParams,
    query: wire.memberQuery,
    response: wire.banPage,
  },
  setTimeout: {
    path: paths.setTimeout,
    params: wire.memberParams,
    body: wire.timeoutBody,
    response: empty,
    status: 204,
  },
  clearTimeout: {
    path: paths.clearTimeout,
    params: wire.memberParams,
    response: empty,
    status: 204,
  },
  createSpace: {
    path: paths.createSpace,
    params: wire.managementGroupParams,
    body: wire.newSpace,
    response: wire.spaceItem,
    status: 201,
  },
  updateSpace: {
    path: paths.updateSpace,
    params: wire.spaceParams,
    body: wire.updateSpace,
    response: wire.spaceItem,
  },
  deleteSpace: {
    path: paths.deleteSpace,
    params: wire.spaceParams,
    response: empty,
    status: 204,
  },
  overwrites: {
    path: paths.overwrites,
    spacePermission: { flag: 'MANAGE_ROLES', spaceParam: 'spaceId' },
    params: wire.spaceParams,
    response: wire.overwriteList,
  },
  setOverwrite: {
    path: paths.setOverwrite,
    spacePermission: { flag: 'MANAGE_ROLES', spaceParam: 'spaceId' },
    params: wire.overwriteParams,
    body: wire.setOverwrite,
    response: empty,
    status: 204,
  },
  deleteOverwrite: {
    path: paths.deleteOverwrite,
    spacePermission: { flag: 'MANAGE_ROLES', spaceParam: 'spaceId' },
    params: wire.overwriteParams,
    response: empty,
    status: 204,
  },
  tags: {
    path: paths.tags,
    params: wire.managementGroupParams,
    response: wire.tagList,
  },
  createTag: {
    path: paths.createTag,
    params: wire.managementGroupParams,
    body: wire.newTag,
    response: wire.tagItem,
    status: 201,
  },
  updateTag: {
    path: paths.updateTag,
    params: wire.tagParams,
    body: wire.updateTag,
    response: wire.tagItem,
  },
  deleteTag: {
    path: paths.deleteTag,
    params: wire.tagParams,
    response: empty,
    status: 204,
  },
  addMemberTag: {
    path: paths.addMemberTag,
    params: wire.memberTagParams,
    response: empty,
    status: 204,
  },
  removeMemberTag: {
    path: paths.removeMemberTag,
    params: wire.memberTagParams,
    response: empty,
    status: 204,
  },
  badges: {
    path: paths.badges,
    params: wire.managementGroupParams,
    response: wire.badgeList,
  },
  grantSchoolBadge: {
    path: paths.grantSchoolBadge,
    params: wire.schoolBadgeParams,
    response: empty,
    status: 204,
  },
  revokeSchoolBadge: {
    path: paths.revokeSchoolBadge,
    params: wire.schoolBadgeParams,
    response: empty,
    status: 204,
  },
  grantPlatformBadge: {
    path: paths.grantPlatformBadge,
    params: wire.platformBadgeParams,
    response: empty,
    status: 204,
  },
  revokePlatformBadge: {
    path: paths.revokePlatformBadge,
    params: wire.platformBadgeParams,
    response: empty,
    status: 204,
  },
  auditLog: {
    path: paths.auditLog,
    params: wire.managementGroupParams,
    query: wire.memberQuery,
    response: wire.auditPage,
  },

  follow: {
    path: paths.follow,
    params: wire.accountParams,
    response: wire.followResult,
  },
  unfollow: {
    path: paths.unfollow,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  followers: {
    path: paths.followers,
    params: wire.accountParams,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  following: {
    path: paths.following,
    params: wire.accountParams,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  accountCounts: {
    path: paths.accountCounts,
    params: wire.accountParams,
    response: wire.accountCounts,
  },
  followRequests: {
    path: paths.followRequests,
    params: empty,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  approveFollowRequest: {
    path: paths.approveFollowRequest,
    params: wire.relationUserParams,
    response: empty,
    status: 204,
  },
  rejectFollowRequest: {
    path: paths.rejectFollowRequest,
    params: wire.relationUserParams,
    response: empty,
    status: 204,
  },
  removeFollower: {
    path: paths.removeFollower,
    params: wire.relationUserParams,
    response: empty,
    status: 204,
  },
  friend: {
    path: paths.friend,
    params: wire.accountParams,
    response: wire.friendResult,
  },
  unfriend: {
    path: paths.unfriend,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  friendRequests: {
    path: paths.friendRequests,
    params: empty,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  friends: {
    path: paths.friends,
    params: empty,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  block: {
    path: paths.block,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  unblock: {
    path: paths.unblock,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  blocks: {
    path: paths.blocks,
    params: empty,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  mute: {
    path: paths.mute,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  unmute: {
    path: paths.unmute,
    params: wire.accountParams,
    response: empty,
    status: 204,
  },
  mutes: {
    path: paths.mutes,
    params: empty,
    query: wire.relationPageQuery,
    response: wire.accountPage,
  },
  relations: {
    path: paths.relations,
    params: empty,
    query: wire.relationQuery,
    response: wire.relationList,
  },
} satisfies {
  [K in PublicRouteKey]: ProxyRoute & { path: (typeof paths)[K] };
};

function prepareRequest(route: ProxyRoute, request: FastifyRequest) {
  const params = route.params.safeParse(request.params ?? {});
  const body = (route.body ?? noBody).safeParse(request.body);
  const query = (route.query ?? empty).safeParse(request.query);
  if (!params.success || !body.success || !query.success) return;

  // URL chuẩn hoá hai đoạn đặc biệt này kể cả khi dấu chấm đã được mã hoá.
  if (
    Object.values(params.data).some((value) => value === '.' || value === '..')
  )
    return;

  const parsedQuery: Query = query.data;
  const serialized = Object.entries(parsedQuery).flatMap<[string, string]>(
    ([key, value]) =>
      value === undefined
        ? []
        : [[key, typeof value === 'object' ? value.join(',') : String(value)]],
  );
  return {
    params: params.data,
    ...(body.data !== undefined && { body: body.data }),
    query: Object.fromEntries(serialized),
  };
}

export function registerCommunityProxies(
  expose: ExposeRoute,
  call: ReturnType<typeof createInternalHttp>,
) {
  for (const route of Object.values(wire.academicRoutes)) {
    expose(
      {
        path: route.publicPath,
        target: route.target,
        method: route.method,
        route,
        ...(route.permission === 'PUBLIC' && { guest: true }),
      },
      async (_request, reply, send) => {
        const response = await send();
        return response.ok
          ? reply.send(route.result.parse(await response.json()))
          : reply;
      },
      true,
      (request) => {
        const params = route.params.safeParse(request.params ?? {});
        const query = route.query.safeParse(request.query ?? {});
        const body = route.body.safeParse(request.body ?? {});
        if (
          !params.success ||
          !query.success ||
          !body.success ||
          (route.method === 'GET' && request.body !== undefined)
        )
          return;
        return {
          params: params.data,
          query: Object.fromEntries(
            Object.entries(query.data).filter(
              (entry): entry is [string, string] =>
                typeof entry[1] === 'string',
            ),
          ),
          ...(route.method === 'PUT' && { body: body.data }),
        };
      },
    );
  }
  for (const key of Object.keys(proxyRoutes) as PublicRouteKey[]) {
    const proxy: ProxyRoute = proxyRoutes[key];
    const route = routes[key];
    expose(
      {
        path: proxy.path,
        target: route.target,
        method: route.method,
        route,
        ...(proxy.spacePermission && {
          spacePermission: proxy.spacePermission,
        }),
      },
      async (request, reply, send, userId) => {
        if (key === 'updateMyAccount' && userId) {
          const { avatarMediaId, bannerMediaId } = wire.updateMyAccount.parse(
            request.body,
          );
          if (avatarMediaId || bannerMediaId) {
            const reserved = await call(
              'media',
              wire.mediaServiceRoutes.reserveProfile,
              {
                body: { ownerId: userId, avatarMediaId, bannerMediaId },
                requestId: request.id,
              },
            );
            if (!reserved.ok) {
              await reserved.body?.cancel();
              throw new Error('Không giữ được ảnh hồ sơ.');
            }
            if (!wire.mediaAccepted.parse(await reserved.json()).accepted)
              return reply
                .code(400)
                .type('application/problem+json')
                .send(wire.p1Failure('p1.invalid_request'));
          }
        }
        const response = await send();
        if (!response.ok) return reply;
        if (proxy.status !== 204 && response.status !== (proxy.status ?? 200)) {
          await response.body?.cancel();
          throw new Error('Status Community không khớp hợp đồng.');
        }
        if (response.status === 204) {
          proxy.response.parse({});
          return reply.code(response.status).send();
        }
        const body = proxy.response.parse(await response.json());
        return reply.code(response.status).send(body);
      },
      true,
      (request) => prepareRequest(proxy, request),
    );
  }
}
