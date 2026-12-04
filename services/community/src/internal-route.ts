import { p1Failure } from '@ltt/contracts';
import type { communityRoutes, P1ProblemCode } from '@ltt/contracts';
import type {
  FastifyReply,
  FastifyRequest,
  ServiceDefinition,
} from '@ltt/service-kit';

import type { z } from 'zod';
import { AccountFailure } from './modules/accounts/application/accounts.js';
import { GroupFailure } from './modules/groups/application/group-failure.js';
import { RelationFailure } from './modules/relations/domain/relation.js';

type Route = (typeof communityRoutes)[keyof typeof communityRoutes];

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

export function communityRoute(
  server: Parameters<ServiceDefinition['routes']>[0],
  { verifyService, verifyAccess }: CommunityRouteAuth,
) {
  return function route(
    definition: Route,
    handler: (
      actor: string,
      request: FastifyRequest,
      reply: FastifyReply,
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
          return await handler(actor.userId, request, reply);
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
  };
}
