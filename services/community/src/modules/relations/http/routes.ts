import {
  accountCounts,
  accountPage,
  accountParams,
  communityRoutes,
  followResult,
  friendResult,
  relationList,
  relationPageQuery,
  relationQuery,
  relationUserParams,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { communityRoute, routeInput } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { Relations } from '../application/relations.js';

export function registerRelationRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: CommunityRouteAuth & { relations: Relations },
) {
  const { relations } = options;
  const route = communityRoute(server, options);

  route(communityRoutes.follow, async (actor, request) => {
    const { id } = routeInput(accountParams, request.params);
    return followResult.parse(await relations.follow(actor, id));
  });
  route(communityRoutes.friend, async (actor, request) => {
    const { id } = routeInput(accountParams, request.params);
    return friendResult.parse(await relations.friend(actor, id));
  });
  route(communityRoutes.accountCounts, async (actor, request) => {
    const { id } = routeInput(accountParams, request.params);
    return accountCounts.parse(await relations.counts(actor, id));
  });
  route(communityRoutes.relations, async (actor, request) => {
    const { accounts } = routeInput(relationQuery, request.query);
    return relationList.parse(await relations.batch(actor, accounts));
  });

  for (const action of [
    'unfollow',
    'unfriend',
    'block',
    'unblock',
    'mute',
    'unmute',
  ] as const) {
    route(communityRoutes[action], async (actor, request, reply) => {
      const { id } = routeInput(accountParams, request.params);
      await relations[action](actor, id);
      return reply.code(204).send();
    });
  }

  const followerActions = {
    approve: communityRoutes.approveFollowRequest,
    reject: communityRoutes.rejectFollowRequest,
    remove: communityRoutes.removeFollower,
  } as const;
  for (const action of ['approve', 'reject', 'remove'] as const) {
    route(followerActions[action], async (actor, request, reply) => {
      const { userId } = routeInput(relationUserParams, request.params);
      await relations.changeFollower(actor, userId, action);
      return reply.code(204).send();
    });
  }

  for (const kind of ['followers', 'following'] as const) {
    route(communityRoutes[kind], async (actor, request) => {
      const { id } = routeInput(accountParams, request.params);
      const query = routeInput(relationPageQuery, request.query);
      return accountPage.parse(
        await relations.accountList(actor, id, kind, query),
      );
    });
  }

  for (const kind of [
    'followRequests',
    'friendRequests',
    'friends',
    'blocks',
    'mutes',
  ] as const) {
    route(communityRoutes[kind], async (actor, request) => {
      const query = routeInput(relationPageQuery, request.query);
      return accountPage.parse(await relations.list(actor, kind, query));
    });
  }
}
