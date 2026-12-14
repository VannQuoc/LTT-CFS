import { guestPostParams, guestPostPreview, p1Routes } from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { failure } from '../../../internal-route.js';
import type { ContentRouteAuth } from '../../../internal-route.js';
import type { PgPosts } from '../infrastructure/pg-posts.js';
import type { createPostAudienceClient } from '../infrastructure/audience.js';

export function registerGuestPostPreview(
  server: Parameters<ServiceDefinition['routes']>[0],
  verify: ContentRouteAuth['verifyService'],
  posts: Pick<PgPosts, 'guestPreview' | 'guestProfilePosts'>,
  confessionEnabled: (school: string) => boolean,
  profileTarget: ReturnType<typeof createPostAudienceClient>['profileTarget'],
  freeViews: () => number,
) {
  for (const route of [p1Routes.guestPostPreview, p1Routes.guestProfilePosts]) {
    server.get(
      route.path,
      {
        exposeHeadRoute: false,
        config: { permission: route.permission, logFailureContext: false },
      },
      async (request, reply) => {
        void reply.header('cache-control', 'no-store');
        try {
          const token = request.headers['x-service-token'];
          if (
            typeof token !== 'string' ||
            (await verify(token, route)) !== 'gateway'
          )
            return failure(reply, 'p1.invalid_session');
          const parsed = guestPostParams.safeParse(request.params);
          if (!parsed.success) return failure(reply, 'p1.not_found');
          if (route === p1Routes.guestProfilePosts) {
            const target = await profileTarget(parsed.data.id);
            if (!target) return failure(reply, 'p1.not_found');
            return (await posts.guestProfilePosts(target, freeViews())).map(
              (post) => guestPostPreview.parse(post),
            );
          }
          const item = await posts.guestPreview(
            parsed.data.id,
            confessionEnabled,
          );
          return item
            ? guestPostPreview.parse(item)
            : failure(reply, 'p1.not_found');
        } catch {
          return failure(reply, 'p1.unavailable');
        }
      },
    );
  }
}
