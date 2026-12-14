import {
  settingsHttpRoutes,
  settingsIfMatch,
  settingsRoutes,
} from '@ltt/contracts';
import type { ExposeRoute } from './p1-proxy-routes.js';

export function registerSettingsProxies(expose: ExposeRoute) {
  for (const route of settingsHttpRoutes) {
    const paths =
      route === settingsRoutes.platform.registry ||
      route === settingsRoutes.school.registry
        ? [route.publicPath, route.publicPath + '/registry']
        : [route.publicPath];
    for (const path of paths)
      expose(
        {
          path,
          route,
          method: route.method,
          target: route.target,
        },
        async (_request, reply, send) => {
          const response = await send();
          if (!response.ok) return reply;
          if (response.status !== 200) {
            await response.body?.cancel();
            throw new Error('Trạng thái phản hồi Settings không hợp lệ.');
          }
          return reply.send(route.result.parse(await response.json()));
        },
        true,
        (request) => {
          const header = request.headers['if-match'];
          const match =
            header === undefined
              ? undefined
              : settingsIfMatch.safeParse(header);
          if (match && (!match.success || route.method !== 'PUT')) return;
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
            ...(match?.success && { ifMatch: `"${match.data}"` }),
            query: Object.fromEntries(
              Object.entries(query.data).filter(
                (entry): entry is [string, string] => entry[1] !== undefined,
              ),
            ),
            ...(route.method !== 'GET' && { body: body.data }),
          };
        },
      );
  }
}
