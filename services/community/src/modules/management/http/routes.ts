import {
  auditPage,
  badgeList,
  banPage,
  communityRoutes,
  communityModerationCommand,
  managementGroupParams,
  memberPage,
  memberParams,
  memberQuery,
  memberRoleParams,
  memberTagParams,
  newRole,
  newSpace,
  newTag,
  overwriteList,
  overwriteParams,
  platformBadgeParams,
  reorderRoles,
  roleItem,
  roleList,
  roleParams,
  schoolBadgeParams,
  setOverwrite,
  spaceItem,
  spaceParams,
  tagItem,
  tagList,
  tagParams,
  timeoutBody,
  updateRole,
  updateSpace,
  updateTag,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityRoute,
  communityServiceRoute,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { Management } from '../application/management.js';

export function registerManagementRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: CommunityRouteAuth & { management: Management },
) {
  const { management } = options;
  const route = communityRoute(server, options);
  communityServiceRoute(
    server,
    communityRoutes.moderationCommand,
    options.verifyService,
    async (request) => {
      const { actorId, groupId, userId, action, minutes, operationId } =
        routeInput(communityModerationCommand, request.body);
      await management.moderate(
        actorId,
        groupId,
        userId,
        action,
        minutes,
        operationId,
      );
      return { applied: true };
    },
  );

  route(communityRoutes.roles, async (actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    return roleList.parse(await management.roles(actor, id));
  });

  route(communityRoutes.createRole, async (actor, request, reply) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(newRole, request.body);
    return reply
      .code(201)
      .send(roleItem.parse(await management.createRole(actor, id, body)));
  });

  route(communityRoutes.updateRole, async (actor, request) => {
    const { id, roleId } = routeInput(
      roleParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(updateRole, request.body);
    return roleItem.parse(await management.updateRole(actor, id, roleId, body));
  });

  route(communityRoutes.deleteRole, async (actor, request, reply) => {
    const { id, roleId } = routeInput(
      roleParams,
      request.params,
      'p1.not_found',
    );
    await management.deleteRole(actor, id, roleId);
    return reply.code(204).send();
  });

  route(communityRoutes.reorderRoles, async (actor, request, reply) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(reorderRoles, request.body);
    await management.reorderRoles(actor, id, body.roleIds);
    return reply.code(204).send();
  });

  route(communityRoutes.addMemberRole, async (actor, request, reply) => {
    const { id, roleId, userId } = routeInput(
      memberRoleParams,
      request.params,
      'p1.not_found',
    );
    await management.memberRole(actor, id, userId, roleId, true);
    return reply.code(204).send();
  });

  route(communityRoutes.removeMemberRole, async (actor, request, reply) => {
    const { id, roleId, userId } = routeInput(
      memberRoleParams,
      request.params,
      'p1.not_found',
    );
    await management.memberRole(actor, id, userId, roleId, false);
    return reply.code(204).send();
  });

  route(communityRoutes.members, async (actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const query = routeInput(memberQuery, request.query);
    return memberPage.parse(await management.members(actor, id, query));
  });

  route(communityRoutes.kickMember, async (actor, request, reply) => {
    const { id, userId } = routeInput(
      memberParams,
      request.params,
      'p1.not_found',
    );
    await management.moderate(actor, id, userId, 'kick');
    return reply.code(204).send();
  });

  route(communityRoutes.banMember, async (actor, request, reply) => {
    const { id, userId } = routeInput(
      memberParams,
      request.params,
      'p1.not_found',
    );
    await management.moderate(actor, id, userId, 'ban');
    return reply.code(204).send();
  });

  route(communityRoutes.unbanMember, async (actor, request, reply) => {
    const { id, userId } = routeInput(
      memberParams,
      request.params,
      'p1.not_found',
    );
    await management.moderate(actor, id, userId, 'unban');
    return reply.code(204).send();
  });

  route(communityRoutes.bans, async (actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const query = routeInput(memberQuery, request.query);
    return banPage.parse(await management.bans(actor, id, query));
  });

  route(communityRoutes.setTimeout, async (actor, request, reply) => {
    const { id, userId } = routeInput(
      memberParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(timeoutBody, request.body);
    await management.moderate(actor, id, userId, 'timeout', body.minutes);
    return reply.code(204).send();
  });

  route(communityRoutes.clearTimeout, async (actor, request, reply) => {
    const { id, userId } = routeInput(
      memberParams,
      request.params,
      'p1.not_found',
    );
    await management.moderate(actor, id, userId, 'timeout');
    return reply.code(204).send();
  });

  route(communityRoutes.createSpace, async (actor, request, reply) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(newSpace, request.body);
    return reply
      .code(201)
      .send(
        spaceItem.parse(await management.createSpace(actor, id, body.name)),
      );
  });

  route(communityRoutes.updateSpace, async (actor, request) => {
    const { id, spaceId } = routeInput(
      spaceParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(updateSpace, request.body);
    return spaceItem.parse(
      await management.updateSpace(actor, id, spaceId, body),
    );
  });

  route(communityRoutes.deleteSpace, async (actor, request, reply) => {
    const { id, spaceId } = routeInput(
      spaceParams,
      request.params,
      'p1.not_found',
    );
    await management.deleteSpace(actor, id, spaceId);
    return reply.code(204).send();
  });

  route(communityRoutes.overwrites, async (actor, request) => {
    const { id, spaceId } = routeInput(
      spaceParams,
      request.params,
      'p1.not_found',
    );
    return overwriteList.parse(await management.overwrites(actor, id, spaceId));
  });

  route(communityRoutes.setOverwrite, async (actor, request, reply) => {
    const { id, spaceId, targetType, targetId } = routeInput(
      overwriteParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(setOverwrite, request.body);
    await management.overwrite(actor, id, spaceId, targetType, targetId, body);
    return reply.code(204).send();
  });

  route(communityRoutes.deleteOverwrite, async (actor, request, reply) => {
    const { id, spaceId, targetType, targetId } = routeInput(
      overwriteParams,
      request.params,
      'p1.not_found',
    );
    await management.overwrite(actor, id, spaceId, targetType, targetId);
    return reply.code(204).send();
  });

  route(communityRoutes.tags, async (actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    return tagList.parse(await management.tags(actor, id));
  });

  route(communityRoutes.createTag, async (actor, request, reply) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const body = routeInput(newTag, request.body);
    return reply
      .code(201)
      .send(tagItem.parse(await management.createTag(actor, id, body)));
  });

  route(communityRoutes.updateTag, async (actor, request) => {
    const { id, tagId } = routeInput(tagParams, request.params, 'p1.not_found');
    const body = routeInput(updateTag, request.body);
    return tagItem.parse(await management.updateTag(actor, id, tagId, body));
  });

  route(communityRoutes.deleteTag, async (actor, request, reply) => {
    const { id, tagId } = routeInput(tagParams, request.params, 'p1.not_found');
    await management.deleteTag(actor, id, tagId);
    return reply.code(204).send();
  });

  route(communityRoutes.addMemberTag, async (actor, request, reply) => {
    const { id, userId, tagId } = routeInput(
      memberTagParams,
      request.params,
      'p1.not_found',
    );
    await management.memberTag(actor, id, userId, tagId, true);
    return reply.code(204).send();
  });

  route(communityRoutes.removeMemberTag, async (actor, request, reply) => {
    const { id, userId, tagId } = routeInput(
      memberTagParams,
      request.params,
      'p1.not_found',
    );
    await management.memberTag(actor, id, userId, tagId, false);
    return reply.code(204).send();
  });

  route(communityRoutes.badges, async (_actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    return badgeList.parse(await management.badges(id));
  });

  route(communityRoutes.grantSchoolBadge, async (actor, request, reply) => {
    const { id, accountId, kind } = routeInput(
      schoolBadgeParams,
      request.params,
      'p1.not_found',
    );
    await management.schoolBadge(actor, id, accountId, kind, true);
    return reply.code(204).send();
  });

  route(communityRoutes.revokeSchoolBadge, async (actor, request, reply) => {
    const { id, accountId, kind } = routeInput(
      schoolBadgeParams,
      request.params,
      'p1.not_found',
    );
    await management.schoolBadge(actor, id, accountId, kind, false);
    return reply.code(204).send();
  });

  route(communityRoutes.grantPlatformBadge, async (actor, request, reply) => {
    const { id, kind } = routeInput(
      platformBadgeParams,
      request.params,
      'p1.not_found',
    );
    await management.platformBadge(actor, id, kind, true);
    return reply.code(204).send();
  });

  route(communityRoutes.revokePlatformBadge, async (actor, request, reply) => {
    const { id, kind } = routeInput(
      platformBadgeParams,
      request.params,
      'p1.not_found',
    );
    await management.platformBadge(actor, id, kind, false);
    return reply.code(204).send();
  });

  route(communityRoutes.auditLog, async (actor, request) => {
    const { id } = routeInput(
      managementGroupParams,
      request.params,
      'p1.not_found',
    );
    const query = routeInput(memberQuery, request.query);
    return auditPage.parse(await management.auditLog(actor, id, query));
  });
}
