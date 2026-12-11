import {
  identityGatewayRoutes,
  signupInviteItem,
  signupInviteRequest,
} from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  p1FailureResponse as failure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { PgSignupInvites } from '../infrastructure/pg-signup-invites.js';

export function signupInviteHandler(
  store: PgSignupInvites,
  verifyService: VerifyService,
  verifyAccess: (token: string) => Promise<SessionActor | undefined>,
  limits: () => Parameters<PgSignupInvites['issue']>[2],
) {
  return async (request: Request, token: string, access: string) => {
    try {
      if (
        !(await authorizedCaller(
          verifyService,
          token,
          identityGatewayRoutes.signupInvites.route,
        ))
      )
        return failure('p1.invalid_session');
      const actor = await verifyAccess(access);
      if (!actor) return failure('p1.invalid_session');
      const input = signupInviteRequest.safeParse(
        await request.json().catch(() => null),
      );
      if (!input.success) return failure('p1.invalid_request');
      const result = await store.issue(
        actor.userId,
        input.data.schoolId,
        limits(),
      );
      if (result.status === 'forbidden') return failure('p1.forbidden');
      if (result.status === 'quota') return failure('p1.conflict');
      return Response.json(
        signupInviteItem.parse({
          code: result.code,
          expiresAt: result.expiresAt,
        }),
        { status: 201, headers: { 'cache-control': 'no-store' } },
      );
    } catch {
      return failure('p1.unavailable');
    }
  };
}
