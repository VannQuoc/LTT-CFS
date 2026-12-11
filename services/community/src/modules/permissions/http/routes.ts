import {
  communityRoutes,
  permissionQuery,
  toPermissionString,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityServiceRoute,
  failure,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import { effectivePermissionDetails } from '../application/permissions.js';
import type { PermissionSnapshotStore } from '../application/permissions.js';

export function registerPermissionRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  store: PermissionSnapshotStore,
  verifyService: CommunityRouteAuth['verifyService'],
) {
  communityServiceRoute(
    server,
    communityRoutes.permissionCheck,
    verifyService,
    async (request, reply) => {
      const { userId, groupId, spaceId, includeScope, requireActive } =
        routeInput(permissionQuery, request.query);
      const result = await effectivePermissionDetails(
        store,
        userId.toLowerCase(),
        groupId,
        spaceId,
      );
      if (!result || (requireActive && !result.active))
        return failure(reply, 'p1.not_found');
      return {
        permissions: toPermissionString(result.permissions),
        member: result.member,
        ...(includeScope && { scope: result.scope }),
      };
    },
  );
}
