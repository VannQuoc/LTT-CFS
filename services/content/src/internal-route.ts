import {
  actingAccountHeader,
  actingAccountId,
  p1Failure,
} from '@ltt/contracts';
import type {
  p1Routes,
  P1ProblemCode,
  storyRoutes,
  postOptionsRoute,
} from '@ltt/contracts';
import type {
  FastifyReply,
  FastifyRequest,
  ServiceDefinition,
} from '@ltt/service-kit';

type Route =
  | Extract<(typeof p1Routes)[keyof typeof p1Routes], { target: 'content' }>
  | (typeof storyRoutes)[keyof typeof storyRoutes]
  | typeof postOptionsRoute;

export function failure(reply: FastifyReply, code: P1ProblemCode) {
  const body = p1Failure(code);
  return reply.code(body.status).type('application/problem+json').send(body);
}

function singleHeader(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export interface ContentRouteAuth {
  verifyService(token: string, route: Route): Promise<string | undefined>;
  verifyAccess(token: string): Promise<{ userId: string } | undefined>;
}

export function contentRoute(
  server: Parameters<ServiceDefinition['routes']>[0],
  { verifyService, verifyAccess }: ContentRouteAuth,
) {
  return function route(
    definition: Route,
    handler: (
      actor: string,
      request: FastifyRequest,
      reply: FastifyReply,
      actingAccount?: string,
    ) => Promise<unknown>,
  ) {
    server.route({
      method: definition.method,
      url: definition.path,
      exposeHeadRoute: false,
      config: { permission: definition.permission },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          const token = singleHeader(request, 'x-service-token') ?? '';
          if ((await verifyService(token, definition)) !== 'gateway')
            return failure(reply, 'p1.invalid_session');
          const authorization = singleHeader(request, 'authorization') ?? '';
          const access = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
          const actor = access && (await verifyAccess(access));
          if (!actor) return failure(reply, 'p1.invalid_session');
          // Gateway xác minh quyền và MFA hiện tại trước khi gọi tuyến quản trị.
          if (request.headers[actingAccountHeader] !== undefined) {
            const parsed = actingAccountId.safeParse(
              singleHeader(request, actingAccountHeader),
            );
            if (
              !('actAs' in definition) ||
              !definition.actAs ||
              !parsed.success
            )
              return failure(reply, 'p1.invalid_request');
            return await handler(
              actor.userId,
              request,
              reply,
              parsed.data.toLowerCase(),
            );
          }
          return await handler(actor.userId, request, reply);
        } catch {
          return failure(reply, 'p1.unavailable');
        }
      },
    });
  };
}
