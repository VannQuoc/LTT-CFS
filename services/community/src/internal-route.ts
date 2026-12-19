import { p1Failure } from '@ltt/contracts';
import type {
  communityRoutes,
  P1ProblemCode,
  storyProfilesRoute,
  campusClassesRoute,
  schoolNewsAccountRoute,
  academicRoutes,
} from '@ltt/contracts';
import type {
  FastifyReply,
  FastifyRequest,
  ServiceDefinition,
} from '@ltt/service-kit';

import type { z } from 'zod';
import { AccountFailure } from './modules/accounts/application/accounts.js';
import { GroupFailure } from './modules/groups/application/group-failure.js';
import { RelationFailure } from './modules/relations/domain/relation.js';

type Route =
  | (typeof communityRoutes)[keyof typeof communityRoutes]
  | typeof storyProfilesRoute
  | typeof campusClassesRoute
  | typeof schoolNewsAccountRoute
  | (typeof academicRoutes)[keyof typeof academicRoutes];
type ServiceRoute = Extract<Route, { permission: 'SERVICE' | 'PUBLIC' }>;
type UserRoute = Exclude<Route, ServiceRoute>;
type Server = Parameters<ServiceDefinition['routes']>[0];
type Handler = (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<unknown>;

export function failure(reply: FastifyReply, code: P1ProblemCode) {
  const body = p1Failure(code);
  return reply.code(body.status).type('application/problem+json').send(body);
}

export function routeInput<T>(
  schema: z.ZodType<T>,
  value: unknown,
  code: 'p1.invalid_request' | 'p1.not_found' = 'p1.invalid_request',
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new GroupFailure(code);
  return parsed.data;
}

function singleHeader(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export interface CommunityRouteAuth {
  verifyService(token: string, route: Route): Promise<string | undefined>;
  verifyAccess(token: string): Promise<{ userId: string } | undefined>;
}

export function communityRoute(server: Server, auth: CommunityRouteAuth) {
  return function route(
    definition: UserRoute,
    handler: (
      actor: string,
      request: FastifyRequest,
      reply: FastifyReply,
    ) => Promise<unknown>,
  ) {
    registerRoute(
      server,
      definition,
      auth.verifyService,
      async (request, reply) => {
        const authorization = singleHeader(request, 'authorization') ?? '';
        const access = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
        const actor = access && (await auth.verifyAccess(access));
        if (!actor) return failure(reply, 'p1.invalid_session');
        // Gateway xác minh quyền và MFA hiện tại trước khi gọi tuyến quản trị.
        return handler(actor.userId, request, reply);
      },
    );
  };
}

export function communityServiceRoute(
  server: Server,
  definition: ServiceRoute,
  verifyService: CommunityRouteAuth['verifyService'],
  handler: Handler,
) {
  registerRoute(server, definition, verifyService, handler);
}

function registerRoute(
  server: Server,
  definition: Route,
  verifyService: CommunityRouteAuth['verifyService'],
  handler: Handler,
) {
  server.route({
    method: definition.method,
    url: definition.path,
    exposeHeadRoute: false,
    config: {
      permission: definition.permission,
      ...(definition.path.includes('/guest-shares') && {
        logFailureContext: false,
      }),
    },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      try {
        const token = singleHeader(request, 'x-service-token') ?? '';
        if (definition.permission === 'SERVICE' && !token)
          return failure(reply, 'p1.invalid_session');
        const caller = await verifyService(token, definition);
        if (
          !caller ||
          !definition.callers.some((allowed) => allowed === caller)
        )
          return failure(reply, 'p1.invalid_session');
        return await handler(request, reply);
      } catch (error) {
        return failure(
          reply,
          error instanceof GroupFailure ||
            error instanceof AccountFailure ||
            error instanceof RelationFailure
            ? error.code
            : 'p1.unavailable',
        );
      }
    },
  });
}
