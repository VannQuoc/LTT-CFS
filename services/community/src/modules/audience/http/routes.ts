import {
  audienceQuery,
  communityRoutes,
  maxAudienceKeys,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityServiceRoute,
  failure,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import { audienceFor } from '../application/audience.js';
import type { AudienceDetailsStore } from '../application/audience.js';

export function registerAudienceRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  store: AudienceDetailsStore,
  verifyService: CommunityRouteAuth['verifyService'],
) {
  communityServiceRoute(
    server,
    communityRoutes.audienceKeys,
    verifyService,
    async (request, reply) => {
      const { userId, includeDetails } = routeInput(
        audienceQuery,
        request.query,
      );
      if (includeDetails) {
        const details = await store.loadDetails(userId);
        return details.keys.length > maxAudienceKeys
          ? failure(reply, 'p1.unavailable')
          : details;
      }
      const keys = await audienceFor(store, userId);
      if (keys.length > maxAudienceKeys)
        return failure(reply, 'p1.unavailable');
      return { keys };
    },
  );
}
