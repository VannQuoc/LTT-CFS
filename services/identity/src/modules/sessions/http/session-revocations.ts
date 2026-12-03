import {
  identitySessionParams,
  identitySessionQuery,
  identitySessionRevokedPayload,
} from '@ltt/contracts';
import type { SessionRevocations } from '../application/session-revocations.js';
import {
  authorizedCaller,
  identityFailure,
  identityJson,
  sessionCursor,
} from './internal-auth.js';
import type { VerifyService } from './internal-auth.js';

const listRoute = {
  method: 'GET',
  path: '/internal/v1/auth/revocations',
} as const;
const lookupRoute = {
  method: 'GET',
  path: '/internal/v1/auth/revocations/:sessionId',
} as const;

export function createSessionRevocationHandlers({
  revocations,
  verifyService,
  pageSize,
}: {
  revocations: SessionRevocations;
  verifyService: VerifyService;
  pageSize: () => number;
}) {
  return {
    async list(request: Request, serviceToken: string) {
      try {
        if (!(await authorizedCaller(verifyService, serviceToken, listRoute)))
          return identityFailure('identity.invalid_session');
        const query = identitySessionQuery.safeParse({
          cursor: sessionCursor(request),
        });
        if (!query.success) return identityFailure('identity.invalid_request');
        const { cursor } = query.data;
        if (!cursor)
          return identityJson(await revocations.list(undefined, pageSize()));
        const [revokedAt, sessionId, extra] = cursor.split('|', 3);
        if (
          extra !== undefined ||
          !identitySessionParams.safeParse({ sessionId }).success ||
          !identitySessionRevokedPayload.safeParse({ revokedAt }).success ||
          !revokedAt ||
          !sessionId
        )
          return identityFailure('identity.invalid_request');
        return identityJson(
          await revocations.list({ revokedAt, sessionId }, pageSize()),
        );
      } catch {
        return identityFailure('identity.unavailable');
      }
    },
    async lookup(sessionId: string, serviceToken: string) {
      try {
        if (!(await authorizedCaller(verifyService, serviceToken, lookupRoute)))
          return identityFailure('identity.invalid_session');
        if (!identitySessionParams.safeParse({ sessionId }).success)
          return identityFailure('identity.invalid_request');
        return identityJson(await revocations.lookup(sessionId));
      } catch {
        return identityFailure('identity.unavailable');
      }
    },
  };
}
