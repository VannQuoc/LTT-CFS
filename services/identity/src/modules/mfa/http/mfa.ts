import {
  identityMfaProof,
  identityStaffAssuranceRequest,
  identityInternalTotpConfirmation,
  identityInternalTotpStart,
} from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityEmpty,
  identityFailure,
  identityJson,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { Mfa } from '../application/mfa.js';

export function createMfaHandlers({
  mfa,
  verifyService,
  verifyAccess,
}: {
  mfa: Mfa;
  verifyService: VerifyService;
  verifyAccess: (token: string) => Promise<SessionActor | undefined>;
}) {
  function handler(
    path: Extract<InternalRoute, { path: string }>['path'],
    run: (request: Request, actor: SessionActor) => Promise<Response>,
  ) {
    return async (
      request: Request,
      serviceToken: string,
      accessToken: string,
    ) => {
      try {
        if (
          !(await authorizedCaller(verifyService, serviceToken, {
            method: 'POST',
            path,
          }))
        )
          return identityFailure('identity.invalid_session');
        const actor = await verifyAccess(accessToken);
        return actor
          ? await run(request, actor)
          : identityFailure('identity.invalid_session');
      } catch {
        return identityFailure('identity.unavailable');
      }
    };
  }

  return {
    start: handler(
      '/internal/v1/auth/mfa/totp/start',
      async (request, actor) => {
        const input = identityInternalTotpStart.safeParse(
          await request.json().catch(() => undefined),
        );
        if (!input.success) return identityFailure('identity.invalid_request');
        const result = await mfa.start(
          actor,
          input.data.hasScopedStaffPermission,
        );
        return result
          ? identityJson(result)
          : identityFailure('identity.mfa_enrollment_denied');
      },
    ),
    confirm: handler(
      '/internal/v1/auth/mfa/totp/confirm',
      async (request, actor) => {
        const input = identityInternalTotpConfirmation.safeParse(
          await request.json().catch(() => undefined),
        );
        if (!input.success) return identityFailure('identity.invalid_request');
        const result = await mfa.confirm(
          actor,
          input.data.code,
          input.data.hasScopedStaffPermission,
        );
        return result
          ? identityJson(result)
          : identityFailure('identity.invalid_code');
      },
    ),
    verify: handler('/internal/v1/auth/mfa/verify', async (request, actor) => {
      const input = identityMfaProof.safeParse(
        await request.json().catch(() => undefined),
      );
      if (!input.success) return identityFailure('identity.invalid_request');
      return (await mfa.verify(actor, input.data))
        ? identityEmpty()
        : identityFailure('identity.invalid_code');
    }),
    assurance: handler(
      '/internal/v1/auth/mfa/staff-assurance',
      async (request, actor) => {
        const input = identityStaffAssuranceRequest.safeParse(
          await request.json().catch(() => undefined),
        );
        if (!input.success) return identityFailure('identity.invalid_request');
        const { hasScopedStaffPermission, sensitive } = input.data;
        return identityJson({
          assurance: await mfa.assurance(
            actor,
            hasScopedStaffPermission,
            sensitive,
          ),
        });
      },
    ),
  };
}
