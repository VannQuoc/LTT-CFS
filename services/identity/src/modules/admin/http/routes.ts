import {
  adminUserCount,
  adminUserPage,
  adminUserParams,
  adminUserQuery,
  identityAdminAccess,
  identityMe,
  p1Failure,
  p1Routes,
} from '@ltt/contracts';
import type { P1ProblemCode } from '@ltt/contracts';
import { z } from 'zod';
import type { Mfa } from '../../mfa/application/mfa.js';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityEmpty,
  identityJson,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { PgDirectory } from '../infrastructure/pg-directory.js';

function failure(code: P1ProblemCode) {
  const body = p1Failure(code);
  return Response.json(body, {
    status: body.status,
    headers: {
      'cache-control': 'no-store',
      'content-type': 'application/problem+json',
    },
  });
}

export function createDirectoryHandlers({
  directory,
  mfa,
  verifyService,
  verifyAccess,
  pageSize,
}: {
  directory: PgDirectory;
  mfa: Mfa;
  verifyService: VerifyService;
  verifyAccess(token: string): Promise<SessionActor | undefined>;
  pageSize(): number;
}) {
  type Route = Extract<
    (typeof p1Routes)[keyof typeof p1Routes],
    { target: 'identity' }
  >;

  function handler(
    route: Route,
    run: (
      request: Request,
      actor: SessionActor,
      id: string,
    ) => Promise<Response>,
  ) {
    return async (
      request: Request,
      token: string,
      access: string,
      id: string,
    ) => {
      try {
        if (!(await authorizedCaller(verifyService, token, route)))
          return failure('p1.invalid_session');
        const actor = await verifyAccess(access);
        if (!actor) return failure('p1.invalid_session');
        if (route.permission === 'SYSTEM_ADMIN') {
          const assurance = await mfa.systemAdminAssurance(actor);
          if (!assurance?.systemAdmin) return failure('p1.forbidden');
          if (!assurance.verified) return failure('p1.reauth_required');
        }
        return await run(request, actor, id);
      } catch {
        return failure('p1.unavailable');
      }
    };
  }

  return {
    [p1Routes.me.path]: handler(p1Routes.me, async (_request, actor) => {
      const user = await directory.me(actor);
      return user
        ? identityJson(identityMe.parse(user))
        : failure('p1.invalid_session');
    }),
    [p1Routes.adminAccess.path]: handler(
      p1Routes.adminAccess,
      async (_request, actor) => {
        const access = await mfa.systemAdminAssurance(actor);
        return access
          ? identityJson(identityAdminAccess.parse(access))
          : failure('p1.invalid_session');
      },
    ),
    [p1Routes.users.path]: handler(p1Routes.users, async (request) => {
      const params = new URL(request.url).searchParams;
      const query = adminUserQuery.safeParse(Object.fromEntries(params));
      if (!query.success || params.size !== new Set(params.keys()).size)
        return failure('p1.invalid_request');
      const { cursor, q } = query.data;
      if (cursor !== undefined && !z.uuid().safeParse(cursor).success)
        return failure('p1.invalid_request');
      return identityJson(
        adminUserPage.parse(await directory.list(cursor, q, pageSize())),
      );
    }),
    [p1Routes.userCount.path]: handler(p1Routes.userCount, async () =>
      identityJson(adminUserCount.parse(await directory.count())),
    ),
    [p1Routes.revokeSessions.path]: handler(
      p1Routes.revokeSessions,
      async (_request, _actor, id) => {
        if (!adminUserParams.safeParse({ id }).success)
          return failure('p1.invalid_request');
        return (await directory.revokeSessions(id))
          ? identityEmpty()
          : failure('p1.not_found');
      },
    ),
  };
}
