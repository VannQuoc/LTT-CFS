import { audienceKeys, communityRoutes, mediaRoutes } from '@ltt/contracts';
import type { createInternalHttp } from './internal-http.js';
import type { ExposeRoute } from './p1-proxy-routes.js';

export function registerMediaProxies(
  expose: ExposeRoute,
  call: ReturnType<typeof createInternalHttp>,
) {
  for (const route of Object.values(mediaRoutes)) {
    expose(
      {
        path: route.publicPath,
        route,
        method: route.method,
        target: route.target,
      },
      async (request, reply, send, viewer) => {
        const scoped =
          route === mediaRoutes.storyVideoOptions ||
          (route === mediaRoutes.ticket &&
            mediaRoutes.ticket.body.parse(request.body).type === 'video/mp4');
        let schoolId: string | undefined;
        if (scoped && viewer) {
          const membership = await call(
            'community',
            communityRoutes.audienceKeys,
            {
              query: { userId: viewer },
              requestId: request.id,
            },
          );
          if (!membership.ok) {
            await membership.body?.cancel();
            throw new Error('Không đọc được trường của phiên.');
          }
          const { keys } = audienceKeys.parse(await membership.json());
          const schools = keys.filter((key) => key.startsWith('school:'));
          if (schools.length === 1)
            schoolId = schools[0]!.slice('school:'.length);
        }
        const response = await send(
          schoolId ? { query: { schoolId } } : undefined,
        );
        if (!response.ok) return reply;
        if (response.status !== 200) {
          await response.body?.cancel();
          throw new Error('Trạng thái phản hồi Media không hợp lệ.');
        }
        const result = route.result.parse(await response.json());
        if (route === mediaRoutes.storyVideoOptions) {
          const cache = response.headers.get('cache-control');
          if (cache) void reply.header('cache-control', cache);
          void reply.header('vary', 'Authorization');
        }
        return reply.send(result);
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
          query:
            route === mediaRoutes.assets
              ? {
                  ids: mediaRoutes.assets.query
                    .parse(request.query)
                    .ids.join(','),
                }
              : {},
          ...(route.method !== 'GET' && { body: body.data }),
        };
      },
    );
  }
}
