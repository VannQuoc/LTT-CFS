import {
  messagingRoutes,
  realtimeRoutes,
  storyRoutes,
  postOptionsRoute,
} from '@ltt/contracts';
import type { ExposeRoute } from './p1-proxy-routes.js';

export function registerMessagingProxies(expose: ExposeRoute) {
  for (const route of [
    ...Object.values(messagingRoutes),
    ...Object.values(realtimeRoutes),
    ...Object.values(storyRoutes),
    postOptionsRoute,
  ]) {
    expose(
      {
        path: route.publicPath,
        target: route.target,
        method: route.method,
        route,
      },
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        void reply.header(
          'cache-control',
          route === postOptionsRoute
            ? (response.headers.get('cache-control') ?? 'no-store')
            : 'no-store',
        );
        if (route === postOptionsRoute)
          void reply.header('vary', 'Authorization');
        return reply.send(route.result.parse(await response.json()));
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
          ...(route.method !== 'GET' && { body: body.data }),
        };
      },
    );
  }
}
