import {
  communityRoutes,
  guestPostParams,
  guestShareItem,
  guestShareTarget,
  guestTokenParams,
  profileItem,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityRoute,
  communityServiceRoute,
  failure,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { PgProfiles } from '../infrastructure/pg-profiles.js';
import type { guestShares } from '../infrastructure/pg-guest-shares.js';

export function registerGuestShares(
  server: Parameters<ServiceDefinition['routes']>[0],
  auth: CommunityRouteAuth,
  store: ReturnType<typeof guestShares>,
  profiles: Pick<PgProfiles, 'read'>,
  ttlHours: () => number,
) {
  const route = communityRoute(server, auth);
  route(communityRoutes.issueGuestShare, async (actor, request, reply) => {
    const target = routeInput(guestShareTarget, request.body);
    const link = await store.issue(actor, target, ttlHours());
    return link
      ? reply.code(201).send(guestShareItem.parse(link))
      : failure(reply, 'p1.not_found');
  });
  route(communityRoutes.revokeGuestShare, async (actor, request, reply) => {
    const { token } = routeInput(
      guestTokenParams,
      request.params,
      'p1.not_found',
    );
    return (await store.revoke(actor, token))
      ? reply.code(204).send()
      : failure(reply, 'p1.not_found');
  });
  communityServiceRoute(
    server,
    communityRoutes.resolveGuestShare,
    auth.verifyService,
    async (request, reply) => {
      const { token } = routeInput(
        guestTokenParams,
        request.params,
        'p1.not_found',
      );
      const target = await store.resolve(token);
      return target
        ? guestShareTarget.parse(target)
        : failure(reply, 'p1.not_found');
    },
  );
  communityServiceRoute(
    server,
    communityRoutes.guestProfilePreview,
    auth.verifyService,
    async (request) => {
      const { id } = routeInput(
        guestPostParams,
        request.params,
        'p1.not_found',
      );
      return profileItem.parse(await profiles.read(id, null, true));
    },
  );
}
