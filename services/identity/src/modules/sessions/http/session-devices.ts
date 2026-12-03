import { identitySessionParams, identitySessionQuery } from '@ltt/contracts';
import type { SessionDevices } from '../application/session-devices.js';
import type { SessionActor } from '../domain/session.js';
import {
  authorizedCaller,
  identityEmpty,
  identityFailure,
  identityJson,
  sessionCursor,
} from './internal-auth.js';
import type { VerifyService } from './internal-auth.js';

const listRoute = {
  method: 'GET',
  path: '/internal/v1/auth/sessions',
} as const;
const revokeRoute = {
  method: 'DELETE',
  path: '/internal/v1/auth/sessions/:sessionId',
} as const;

// The HTTP bridge passes the service credential and original user access token separately.
export function createSessionDeviceHandlers({
  devices,
  verifyService,
  verifyAccess,
  pageSize,
}: {
  devices: SessionDevices;
  verifyService: VerifyService;
  verifyAccess: (token: string) => Promise<SessionActor | undefined>;
  pageSize: () => number;
}) {
  async function authorize(
    serviceToken: string,
    accessToken: string,
    route: typeof listRoute | typeof revokeRoute,
  ) {
    if (await authorizedCaller(verifyService, serviceToken, route)) {
      return verifyAccess(accessToken);
    }
  }

  return {
    async list(request: Request, serviceToken: string, accessToken: string) {
      try {
        const actor = await authorize(serviceToken, accessToken, listRoute);
        if (!actor) return identityFailure('identity.invalid_session');
        const query = identitySessionQuery.safeParse({
          cursor: sessionCursor(request),
        });
        if (!query.success) return identityFailure('identity.invalid_request');
        const { cursor } = query.data;
        if (
          cursor &&
          !identitySessionParams.safeParse({ sessionId: cursor }).success
        )
          return identityFailure('identity.invalid_request');
        const page = await devices.list(actor, cursor, pageSize());
        return page
          ? identityJson(page)
          : identityFailure('identity.invalid_session');
      } catch {
        return identityFailure('identity.unavailable');
      }
    },
    async revoke(sessionId: string, serviceToken: string, accessToken: string) {
      try {
        const actor = await authorize(serviceToken, accessToken, revokeRoute);
        if (!actor) return identityFailure('identity.invalid_session');
        if (!identitySessionParams.safeParse({ sessionId }).success)
          return identityFailure('identity.invalid_request');
        const result = await devices.revoke(actor, sessionId);
        return result === 'revoked'
          ? identityEmpty()
          : identityFailure(`identity.${result}`);
      } catch {
        return identityFailure('identity.unavailable');
      }
    },
  };
}
