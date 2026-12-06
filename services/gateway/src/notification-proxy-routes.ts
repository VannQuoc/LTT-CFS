import { notificationRoutes } from '@ltt/contracts';
import type { ExposeRoute } from './p1-proxy-routes.js';

export function registerNotificationProxies(expose: ExposeRoute) {
  for (const route of Object.values(notificationRoutes)) {
    expose(
      {
        path: route.publicPath,
        route,
        method: route.method,
        target: route.target,
      },
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        if (response.status !== 200) {
          await response.body?.cancel();
          throw new Error('Trạng thái phản hồi Notification không hợp lệ.');
        }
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
