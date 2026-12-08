import type { z } from 'zod';
import {
  notificationActivityHeader,
  notificationRoutes,
  p1Failure,
} from '@ltt/contracts';
import type {
  FastifyRequest,
  SettingsClient,
  ServiceDefinition,
  createAccessTokenVerifier,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import type { PgPush } from '../infrastructure/pg-push.js';
import type { createWebPush } from '../infrastructure/web-push.js';
import type { PgNotifications } from '../infrastructure/pg-notifications.js';

function header(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function registerNotificationRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  store: PgNotifications,
  settings: SettingsClient,
  pushStore: PgPush,
  push: ReturnType<typeof createWebPush> | undefined,
  verifyService: ReturnType<typeof createServiceTokenVerifier>,
  verifyAccess: ReturnType<typeof createAccessTokenVerifier>,
) {
  const unavailable = Symbol();
  const invalid = Symbol();
  function register<P, Q, B, R>(
    route: {
      method: 'GET' | 'POST';
      path: `/internal/${string}`;
      permission: 'OWN_SESSION';
      params: z.ZodType<P>;
      query: z.ZodType<Q>;
      body: z.ZodType<B>;
      result: z.ZodType<R>;
    },
    handle: (
      userId: string,
      params: P,
      query: Q,
      body: B,
      activity: boolean,
    ) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        const fail = (code: Parameters<typeof p1Failure>[0]) => {
          const problem = p1Failure(code);
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        };
        try {
          const caller = await verifyService(
            header(request, 'x-service-token') ?? '',
            route,
          );
          const token = /^Bearer ([^\s,]+)$/iu.exec(
            header(request, 'authorization') ?? '',
          )?.[1];
          const actor =
            caller === 'gateway' && token && (await verifyAccess(token));
          if (!actor) return fail('p1.invalid_session');
          const params = route.params.safeParse(request.params ?? {});
          const query = route.query.safeParse(request.query ?? {});
          const body = route.body.safeParse(request.body ?? {});
          if (
            !params.success ||
            !query.success ||
            !body.success ||
            (route.method === 'GET' && request.body !== undefined)
          )
            return fail('p1.invalid_request');
          const result = await handle(
            actor.userId,
            params.data,
            query.data,
            body.data,
            header(request, notificationActivityHeader) === '1',
          );
          if (result === unavailable) return fail('p1.unavailable');
          if (result === invalid) return fail('p1.invalid_request');
          return reply.send(route.result.parse(result));
        } catch {
          return fail('p1.unavailable');
        }
      },
    });
  }

  register(notificationRoutes.list, (userId, _params, query, _body, activity) =>
    store.list(
      userId,
      query.cursor,
      Math.min(
        Number(query.limit ?? settings.get('notification.pageSize')),
        settings.get('notification.maxPageSize'),
      ),
      activity,
    ),
  );
  register(
    notificationRoutes.unread,
    (userId, _params, _query, _body, activity) =>
      store.unread(userId, activity),
  );
  register(
    notificationRoutes.readOne,
    (userId, { id }, _query, _body, activity) =>
      store.read(userId, id, activity),
  );
  register(
    notificationRoutes.readAll,
    (userId, _params, _query, _body, activity) =>
      store.read(userId, undefined, activity),
  );
  register(notificationRoutes.pushKey, async () =>
    push ? { publicKey: push.publicKey } : unavailable,
  );
  register(
    notificationRoutes.subscribe,
    async (userId, _params, _query, { endpoint }) => {
      if (!push) return unavailable;
      if (!push.accepts(endpoint)) return invalid;
      return pushStore.subscribe(
        userId,
        new URL(endpoint).href,
        settings.get('notification.push.maxSubscriptions'),
      );
    },
  );
  register(
    notificationRoutes.unsubscribe,
    (userId, _params, _query, { endpoint }) =>
      pushStore.unsubscribe(userId, new URL(endpoint).href),
  );
}
