import {
  communityRoutes,
  createdInvite,
  groupItem,
  groupDiscoverySettings,
  groupParams,
  inviteCodeParams,
  inviteList,
  inviteParams,
  joinRequestPage,
  joinRequestParams,
  joinRequestQuery,
  joinResult,
  newGroup,
  newInvite,
  newSchool,
  spaceList,
  transferGroupOwner,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { communityRoute, routeInput } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { Groups } from '../application/groups.js';

export function registerGroupRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: CommunityRouteAuth & { groups: Groups },
) {
  const { groups } = options;
  const route = communityRoute(server, options);

  route(communityRoutes.createSchool, async (actor, request, reply) => {
    const body = routeInput(newSchool, request.body);
    const result = groupItem.parse(await groups.createSchool(actor, body));
    return reply.code(201).send(result);
  });
  route(communityRoutes.createGroup, async (actor, request, reply) => {
    const body = routeInput(newGroup, request.body);
    const result = groupItem.parse(await groups.createGroup(actor, body));
    return reply.code(201).send(result);
  });
  route(communityRoutes.group, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const result = groupItem.parse(await groups.group(actor, id));
    return result;
  });
  route(communityRoutes.groupDiscovery, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const body = routeInput(groupDiscoverySettings, request.body);
    return groupItem.parse(await groups.changeDiscovery(actor, id, body));
  });
  route(communityRoutes.groupSpaces, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const result = spaceList.parse(await groups.spaces(actor, id));
    return result;
  });
  route(communityRoutes.joinGroup, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const result = joinResult.parse(await groups.join(actor, id));
    return result;
  });
  route(communityRoutes.leaveGroup, async (actor, request, reply) => {
    const { id } = routeInput(groupParams, request.params);
    await groups.leave(actor, id);
    return reply.code(204).send();
  });
  route(communityRoutes.cancelJoinRequest, async (actor, request, reply) => {
    const { id } = routeInput(groupParams, request.params);
    await groups.cancel(actor, id);
    return reply.code(204).send();
  });
  route(communityRoutes.joinRequests, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const result = joinRequestPage.parse(
      await groups.requests(
        actor,
        id,
        routeInput(joinRequestQuery, request.query),
      ),
    );
    return result;
  });
  route(communityRoutes.approveJoinRequest, async (actor, request, reply) => {
    const { id } = routeInput(joinRequestParams, request.params);
    await groups.decide(actor, id, 'approved');
    return reply.code(204).send();
  });
  route(communityRoutes.rejectJoinRequest, async (actor, request, reply) => {
    const { id } = routeInput(joinRequestParams, request.params);
    await groups.decide(actor, id, 'rejected');
    return reply.code(204).send();
  });
  route(communityRoutes.createInvite, async (actor, request, reply) => {
    const { id } = routeInput(groupParams, request.params);
    const body = routeInput(newInvite, request.body);
    const result = createdInvite.parse(
      await groups.createInvite(actor, id, body),
    );
    return reply.code(201).send(result);
  });
  route(communityRoutes.invites, async (actor, request) => {
    const { id } = routeInput(groupParams, request.params);
    const result = inviteList.parse(await groups.invites(actor, id));
    return result;
  });
  route(communityRoutes.revokeInvite, async (actor, request, reply) => {
    const { id, inviteId } = routeInput(inviteParams, request.params);
    await groups.revoke(actor, id, inviteId);
    return reply.code(204).send();
  });
  route(communityRoutes.acceptInvite, async (actor, request) => {
    const { code } = routeInput(
      inviteCodeParams,
      request.params,
      'p1.not_found',
    );
    const result = joinResult.parse(
      await groups.accept(actor, code.toLowerCase()),
    );
    return result;
  });
  route(communityRoutes.transferGroupOwner, async (actor, request, reply) => {
    const { id } = routeInput(groupParams, request.params);
    const body = routeInput(transferGroupOwner, request.body);
    await groups.transfer(actor, id, body.userId);
    return reply.code(204).send();
  });
}
