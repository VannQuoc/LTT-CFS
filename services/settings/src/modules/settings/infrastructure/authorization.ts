import {
  communityRoutes,
  hasPermission,
  identityAdminAccess,
  internalRoutes,
  p1Routes,
  permissionResult,
  settingsRegistry,
} from '@ltt/contracts';
import type { GroupKind, P1ProblemCode } from '@ltt/contracts';
import {
  captureTrace,
  createAccessTokenVerifier,
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import type { ServiceTokenKeySource } from '@ltt/service-kit';
import type { env } from '../../../env.js';

export class SettingsAccessError extends Error {
  readonly code: P1ProblemCode;
  constructor(code: P1ProblemCode) {
    super(code);
    this.code = code;
  }
}

export function createSettingsAuthorization(
  options: ReturnType<typeof env.read>,
  keyFor: ServiceTokenKeySource,
  timeoutMs: () => number | Promise<number> = () =>
    settingsRegistry['ops.serviceHttp.timeoutMs'].default,
) {
  const verifyService = createServiceTokenVerifier('settings', keyFor);
  const verifyAccess = createAccessTokenVerifier({
    keyFor,
    issuer: 'identity',
    audience: 'ltt',
  });
  const sign = createServiceTokenSigner(
    'settings',
    options.SERVICE_SIGNING_KEY,
  );
  async function call(
    route: typeof p1Routes.adminAccess | typeof communityRoutes.permissionCheck,
    requestId: string,
    authorization?: string,
    query?: URLSearchParams,
  ) {
    if (!internalRoutes.allows(route.target, route, 'settings'))
      throw new SettingsAccessError('p1.unavailable');
    const origin =
      route.target === 'identity'
        ? (options.IDENTITY_ORIGIN ?? 'http://identity:3000')
        : (options.COMMUNITY_ORIGIN ?? 'http://community:3000');
    const url = new URL(route.path, origin);
    if (query) url.search = query.toString();
    const trace = captureTrace(requestId);
    const response = await fetch(url, {
      method: route.method,
      headers: {
        'x-service-token': sign(route.target),
        'x-request-id': requestId,
        ...(trace.traceparent && { traceparent: trace.traceparent }),
        ...(trace.tracestate && { tracestate: trace.tracestate }),
        ...(authorization && { authorization }),
      },
      redirect: 'error',
      signal: AbortSignal.timeout(await timeoutMs()),
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (route.target === 'identity' && response.status === 401)
        throw new SettingsAccessError('p1.invalid_session');
      if (route.target === 'community' && response.status === 404)
        throw new SettingsAccessError('p1.forbidden');
      throw new SettingsAccessError('p1.unavailable');
    }
    return response.json() as Promise<unknown>;
  }
  return {
    verifyService,
    async authenticate(
      authorization: string,
      admin: boolean,
      requestId: string,
      scopedReauth = false,
    ) {
      const token = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
      const actor = token && (await verifyAccess(token));
      if (!actor) throw new SettingsAccessError('p1.invalid_session');
      const result = identityAdminAccess.parse(
        await call(
          p1Routes.adminAccess,
          requestId,
          authorization,
          scopedReauth
            ? new URLSearchParams({ includeFreshMfa: 'true' })
            : undefined,
        ),
      );
      if (admin && !result.systemAdmin)
        throw new SettingsAccessError('p1.forbidden');
      if ((admin && !result.verified) || (scopedReauth && !result.freshMfa))
        throw new SettingsAccessError('p1.reauth_required');
      return actor.userId.toLowerCase();
    },
    async scope(
      userId: string,
      scope: 'school' | 'group',
      scopeId: string,
      requestId: string,
      access: 'manage' | 'member' = 'manage',
    ): Promise<{
      schoolId?: string | undefined;
      groupKind?: GroupKind | undefined;
    }> {
      const query = new URLSearchParams({
        userId,
        groupId: scopeId,
        includeScope: 'true',
      });
      const result = permissionResult.parse(
        await call(
          communityRoutes.permissionCheck,
          requestId,
          undefined,
          query,
        ),
      );
      const permission =
        scope === 'school' ? 'MANAGE_SCHOOL_SETTINGS' : 'MANAGE_GROUP';
      if (
        !result.scope ||
        (scope === 'school') !== (result.scope.type === 'school') ||
        !(access === 'member'
          ? result.member
          : hasPermission(BigInt(result.permissions), permission))
      )
        throw new SettingsAccessError('p1.forbidden');
      if (scope === 'school') return { schoolId: scopeId };
      return {
        schoolId:
          result.scope.type === 'school'
            ? scopeId
            : (result.scope.schoolId ?? undefined),
        groupKind:
          result.scope.type === 'custom' ? 'independent' : result.scope.type,
      };
    },
  };
}
