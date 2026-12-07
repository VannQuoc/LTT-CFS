import { campusRoutes } from '@ltt/contracts';
import type { ExposeRoute } from './p1-proxy-routes.js';

export function registerCampusProxies(expose: ExposeRoute) {
  for (const route of Object.values(campusRoutes)) {
    expose(
      {
        path: route.publicPath,
        method: route.method,
        target: route.target,
        route,
      },
      async (request, reply, send) => {
        const tag = request.headers['if-none-match'];
        const response = await send(
          typeof tag === 'string' ? { ifNoneMatch: tag } : undefined,
        );
        const etag = response.headers.get('etag');
        if (etag) void reply.header('etag', etag);
        const cache = response.headers.get('cache-control');
        if (cache) void reply.header('cache-control', cache);
        if (response.status === 304) return reply.code(304).send();
        if (!response.ok) return reply;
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
          ((route.method === 'GET' || route.method === 'DELETE') &&
            request.body !== undefined)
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
          ...((route.method === 'POST' || route.method === 'PUT') && {
            body: body.data,
          }),
        };
      },
    );
  }
}
