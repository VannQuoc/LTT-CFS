import { erasureEmptyInput, erasureState, p1Routes } from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityJson,
  p1FailureResponse as failure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { ErasureOperation } from '../application/erasure.js';

const routes = {
  GET: p1Routes.erasure,
  POST: p1Routes.requestErasure,
  DELETE: p1Routes.cancelErasure,
} as const;

export function createErasureHandler({
  operations,
  verifyService,
  verifyAccess,
}: {
  operations: Record<keyof typeof routes, ErasureOperation>;
  verifyService: VerifyService;
  verifyAccess(token: string): Promise<SessionActor | undefined>;
}) {
  return async (request: Request, token: string, access: string) => {
    try {
      const method = request.method as keyof typeof routes;
      if (!(await authorizedCaller(verifyService, token, routes[method])))
        return failure('p1.invalid_session');
      const actor = await verifyAccess(access);
      if (!actor) return failure('p1.invalid_session');

      const query = Object.fromEntries(new URL(request.url).searchParams);
      const body: unknown = request.body
        ? await request.json().catch(() => null)
        : {};
      if (
        !erasureEmptyInput.safeParse(query).success ||
        !erasureEmptyInput.safeParse(body).success
      )
        return failure('p1.invalid_request');

      const result = await operations[method](actor);
      return typeof result === 'string'
        ? failure(result)
        : identityJson(erasureState.parse(result));
    } catch {
      return failure('p1.unavailable');
    }
  };
}
