import {
  identityAcceptedResponse,
  identityGatewayRoutes,
  identityInternalEmailRequest,
  identityInternalOtpConfirmation,
  identityInternalPasswordReset,
} from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import type { EmailVerification } from '../application/email-verification.js';
import type { PasswordReset } from '../application/password-reset.js';
import {
  authorizedCaller,
  identityEmpty,
  identityFailure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';

function accepted() {
  const { body, status } = identityAcceptedResponse;
  return Response.json(body, {
    status,
    headers: { 'cache-control': 'no-store' },
  });
}

export function createCredentialRecoveryHandlers({
  emailVerification,
  passwordReset,
  verifyService,
  scheduleOtp,
}: {
  emailVerification: EmailVerification;
  passwordReset: PasswordReset;
  verifyService: VerifyService;
  scheduleOtp?: (send: () => Promise<unknown>) => void;
}) {
  function handler(
    route: InternalRoute,
    run: (body: unknown) => Promise<Response>,
  ) {
    return async (request: Request, serviceToken: string) => {
      let response: Response;
      try {
        if (await authorizedCaller(verifyService, serviceToken, route)) {
          const body: unknown = await request.json().catch(() => undefined);
          response = await run(body);
        } else {
          response = identityFailure('identity.invalid_session');
        }
      } catch {
        response = identityFailure('identity.unavailable');
      }
      response.headers.set('referrer-policy', 'no-referrer');
      return response;
    };
  }

  return {
    verifyEmail: handler(
      identityGatewayRoutes.verifyEmail.route,
      async (body) => {
        const input = identityInternalOtpConfirmation.safeParse(body);
        if (!input.success) return identityFailure('identity.invalid_request');
        const { email, code, source } = input.data;
        const result = await emailVerification.confirm(email, code, source);
        return result === 'verified'
          ? identityEmpty()
          : identityFailure('identity.invalid_code');
      },
    ),
    resendOtp: handler(identityGatewayRoutes.resendOtp.route, async (body) => {
      const input = identityInternalEmailRequest.safeParse(body);
      if (!input.success) return identityFailure('identity.invalid_request');
      const result = await emailVerification.resend(input.data, scheduleOtp);
      return result === 'challenge_required'
        ? identityFailure('identity.challenge_required')
        : accepted();
    }),
    requestPasswordReset: handler(
      identityGatewayRoutes.requestPasswordReset.route,
      async (body) => {
        const input = identityInternalEmailRequest.safeParse(body);
        if (!input.success) return identityFailure('identity.invalid_request');
        return (await passwordReset.request(input.data)) === 'accepted'
          ? accepted()
          : identityFailure('identity.challenge_required');
      },
    ),
    confirmPasswordReset: handler(
      identityGatewayRoutes.confirmPasswordReset.route,
      async (body) => {
        const input = identityInternalPasswordReset.safeParse(body);
        if (!input.success) return identityFailure('identity.invalid_request');
        const result = await passwordReset.confirm(input.data);
        if (result.code === 'changed') return identityEmpty();
        const response = identityFailure(`identity.${result.code}`);
        if (result.code === 'hash_busy')
          response.headers.set('retry-after', String(result.retryAfterSeconds));
        return response;
      },
    ),
  };
}
