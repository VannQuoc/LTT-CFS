import {
  communityRoutes,
  hasPermission,
  identityAdminAccess,
  identityRoutes,
  identityStaffAssurance,
  internalRoutes,
  moderationScope,
  p1Problem,
  p1Routes,
  permissionResult,
} from '@ltt/contracts';
import type { InternalRoute, PermissionName } from '@ltt/contracts';
import {
  captureTrace,
  createAccessTokenVerifier,
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import type { ServiceTokenKeySource } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../../../env.js';
import { ModerationFailure, requireCase } from './failure.js';

export type Scope = z.output<typeof moderationScope>;

export function createUpstream(
  options: ReturnType<typeof env.read>,
  keyFor: ServiceTokenKeySource,
  timeoutMs: () => number,
) {
  const sign = createServiceTokenSigner(
    'moderation',
    options.SERVICE_SIGNING_KEY,
  );
  const verifyService = createServiceTokenVerifier('moderation', keyFor);
  const verifyAccess = createAccessTokenVerifier({
    keyFor,
    issuer: 'identity',
    audience: 'ltt',
  });
  const staffRoute = identityRoutes.find(
    (route) => route.path === '/internal/v1/auth/mfa/staff-assurance',
  );
  const origins = {
    campus: options.CAMPUS_ORIGIN ?? 'http://campus:3000',
    identity: options.IDENTITY_ORIGIN ?? 'http://identity:3000',
    content: options.CONTENT_ORIGIN ?? 'http://content:3000',
    messaging: options.MESSAGING_ORIGIN ?? 'http://messaging:3000',
    community: options.COMMUNITY_ORIGIN ?? 'http://community:3000',
  };

  function context(requestId: string, authorization: string) {
    async function call<T>(
      route: Extract<InternalRoute, { method: string }> & {
        target: keyof typeof origins;
      },
      result: z.ZodType<T>,
      input?: { query?: URLSearchParams; body?: object },
    ): Promise<T> {
      requireCase(
        internalRoutes.allows(route.target, route, 'moderation'),
        'p1.unavailable',
      );
      const url = new URL(route.path, origins[route.target]);
      if (input?.query) url.search = input.query.toString();
      const trace = captureTrace(requestId);
      const response = await fetch(url, {
        method: route.method,
        headers: {
          'x-service-token': sign(route.target),
          'x-request-id': requestId,
          ...(trace.traceparent && { traceparent: trace.traceparent }),
          ...(trace.tracestate && { tracestate: trace.tracestate }),
          ...(route.target === 'identity' && { authorization }),
          ...(input?.body && { 'content-type': 'application/json' }),
        },
        ...(input?.body && { body: JSON.stringify(input.body) }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
      });
      if (!response.ok) {
        const problem = p1Problem.safeParse(await response.json());
        throw new ModerationFailure(
          problem.success && problem.data.status === response.status
            ? problem.data.code
            : 'p1.unavailable',
        );
      }
      return result.parse(await response.json());
    }
    async function permissions(userId: string, scopeId: string) {
      try {
        return await call(communityRoutes.permissionCheck, permissionResult, {
          query: new URLSearchParams({
            userId,
            groupId: scopeId,
            includeScope: 'true',
          }),
        });
      } catch (error) {
        if (error instanceof ModerationFailure && error.code === 'p1.not_found')
          return;
        throw error;
      }
    }
    return { call, permissions };
  }
  async function authenticate(requestId: string, authorization: string) {
    const token = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
    const actor = token && (await verifyAccess(token));
    requireCase(actor, 'p1.invalid_session');
    const { call, permissions } = context(requestId, authorization);
    const access = await call(p1Routes.adminAccess, identityAdminAccess);
    const userId = actor.userId.toLowerCase();

    let staff: Promise<{ assurance: string }> | undefined;
    async function allowed(scope: Scope, flag: PermissionName) {
      if (scope.tier === 'platform')
        return access.systemAdmin && access.verified;
      const result = await permissions(userId, scope.scopeId);
      const permission =
        !!result?.scope &&
        (result.scope.type === 'school') === (scope.tier === 'school') &&
        hasPermission(BigInt(result.permissions), flag);
      if (!permission || flag === 'VIEW_SPACE') return permission;
      requireCase(staffRoute, 'p1.unavailable');
      staff ??= call(
        { ...staffRoute, target: 'identity' },
        identityStaffAssurance,
        {
          body: { hasScopedStaffPermission: true, sensitive: true },
        },
      );
      const { assurance } = await staff;
      if (assurance !== 'staff')
        throw new ModerationFailure('p1.reauth_required');
      return true;
    }

    async function authorize(scope: Scope, flag: PermissionName) {
      if (scope.tier === 'platform' && access.systemAdmin && !access.verified)
        throw new ModerationFailure('p1.reauth_required');
      requireCase(await allowed(scope, flag), 'p1.forbidden');
    }
    return { userId, access, call, permissions, allowed, authorize };
  }
  return { verifyService, authenticate };
}

export type Actor = Awaited<
  ReturnType<ReturnType<typeof createUpstream>['authenticate']>
>;
