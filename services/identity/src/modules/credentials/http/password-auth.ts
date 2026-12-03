import {
  identityGatewayRoutes,
  identityInternalLogin,
  identityInternalRefresh,
  identityInternalRegistration,
  identityRegistrationResponse,
} from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import type { Sessions } from '../../sessions/application/sessions.js';
import type { IssuedTokens } from '../../sessions/application/sessions.js';
import type { SessionPolicy } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityFailure,
  identityJson,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { PasswordAccounts } from '../application/password-accounts.js';
import type { PasswordPolicy } from '../domain/credentials.js';

function access({ refreshExpiresAt, ...tokens }: IssuedTokens) {
  return identityJson({
    accessToken: tokens.accessToken,
    expiresInSeconds: tokens.expiresInSeconds,
    refreshToken: tokens.refreshToken,
    refreshExpiresAt: refreshExpiresAt.toISOString(),
  });
}

function failure(result: {
  code: Parameters<typeof identityFailure>[0] extends `identity.${infer Code}`
    ? Code | 'invalid_registration'
    : never;
  retryAfterSeconds?: number;
}) {
  const response = identityFailure(
    result.code === 'invalid_registration'
      ? 'identity.invalid_request'
      : `identity.${result.code}`,
  );
  if (result.retryAfterSeconds !== undefined)
    response.headers.set('retry-after', String(result.retryAfterSeconds));
  return response;
}

export function createPasswordAuthHandlers({
  accounts,
  sessions,
  verifyService,
  passwordPolicy,
  sessionPolicy,
  refreshPolicy,
  initialOtp,
}: {
  accounts: Pick<PasswordAccounts, 'register' | 'verifyLogin'>;
  sessions: Pick<Sessions, 'open' | 'refresh'>;
  verifyService: VerifyService;
  passwordPolicy: () => PasswordPolicy;
  sessionPolicy: () => SessionPolicy;
  refreshPolicy: () => Parameters<Sessions['refresh']>[1];
  initialOtp: (input: { email: string; userId: string }) => void;
}) {
  function handle(
    route: InternalRoute,
    run: (body: unknown) => Promise<Response>,
  ) {
    return async (request: Request, token: string) => {
      try {
        if (!(await authorizedCaller(verifyService, token, route)))
          return identityFailure('identity.invalid_session');
        return await run(await request.json().catch(() => undefined));
      } catch {
        return identityFailure('identity.unavailable');
      }
    };
  }

  const { register, login, refresh } = identityGatewayRoutes;
  return {
    register: handle(register.route, async (body) => {
      const input = identityInternalRegistration.safeParse(body);
      if (!input.success) return identityFailure('identity.invalid_request');
      const result = await accounts.register(input.data, passwordPolicy());
      if (!result.ok && result.code !== 'email_taken') return failure(result);
      if (result.ok)
        initialOtp({ email: input.data.email, userId: result.userId });
      const accepted = identityRegistrationResponse(result);
      return Response.json(accepted.body, {
        status: accepted.status,
        headers: { 'cache-control': 'no-store' },
      });
    }),
    login: handle(login.route, async (body) => {
      const input = identityInternalLogin.safeParse(body);
      if (!input.success) return identityFailure('identity.invalid_request');
      const result = await accounts.verifyLogin(input.data, passwordPolicy());
      if (!result.ok) return failure(result);
      const issued = await sessions.open(
        {
          userId: result.userId,
          credentialVersion: result.credentialVersion,
          device: input.data.device,
        },
        sessionPolicy(),
      );
      return issued.ok ? access(issued) : failure(issued);
    }),
    refresh: handle(refresh.route, async (body) => {
      const input = identityInternalRefresh.safeParse(body);
      if (!input.success) return identityFailure('identity.invalid_request');
      const issued = await sessions.refresh(
        input.data.refreshToken,
        refreshPolicy(),
      );
      return issued.ok ? access(issued) : failure(issued);
    }),
  };
}
