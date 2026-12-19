import { academicRoutes } from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityRoute,
  communityServiceRoute,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import type { Academics } from '../infrastructure/academic.js';

export function registerAcademicRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  auth: CommunityRouteAuth,
  store: Academics,
) {
  const route = communityRoute(server, auth);
  communityServiceRoute(
    server,
    academicRoutes.classes,
    auth.verifyService,
    async (request) => {
      const { schoolId } = routeInput(
        academicRoutes.classes.params,
        request.params,
      );
      const { cursor } = routeInput(
        academicRoutes.classes.query,
        request.query,
      );
      return academicRoutes.classes.result.parse(
        await store.classes(schoolId, cursor),
      );
    },
  );
  route(academicRoutes.me, async (actor) => store.read(actor));
  route(academicRoutes.change, async (actor, request) => {
    const { schoolId, ...choice } = routeInput(
      academicRoutes.change.body,
      request.body,
    );
    return academicRoutes.change.result.parse(
      await store.change(actor, schoolId, choice),
    );
  });
}
