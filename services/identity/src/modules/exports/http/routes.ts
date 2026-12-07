import { erasureEmptyInput, exportParams, p1Routes } from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityJson,
  p1FailureResponse as failure,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { PgExports } from '../infrastructure/pg-exports.js';

export function exportHandlers(
  store: PgExports | undefined,
  verifyService: VerifyService,
  verifyAccess: (token: string) => Promise<SessionActor | undefined>,
) {
  return {
    [p1Routes.exportState.path]: handle(false),
    [p1Routes.exportDownload.path]: handle(true),
  };

  function handle(download: boolean) {
    return async (
      request: Request,
      serviceToken: string,
      access: string,
      id: string,
    ) => {
      try {
        const route = download
          ? p1Routes.exportDownload
          : request.method === 'POST'
            ? p1Routes.requestExport
            : p1Routes.exportState;
        if (!(await authorizedCaller(verifyService, serviceToken, route)))
          return failure('p1.invalid_session');
        const actor = await verifyAccess(access);
        if (!actor) return failure('p1.invalid_session');
        const parsed = exportParams.safeParse({ id });
        if (
          !erasureEmptyInput.safeParse(
            Object.fromEntries(new URL(request.url).searchParams),
          ).success ||
          !erasureEmptyInput.safeParse(
            request.body ? await request.json().catch(() => null) : {},
          ).success ||
          (download && !parsed.success)
        )
          return failure('p1.invalid_request');
        if (!store) return failure('p1.unavailable');
        const result =
          download && parsed.success
            ? await store.download(actor, parsed.data.id)
            : request.method === 'POST'
              ? await store.request(actor)
              : await store.state(actor);
        return typeof result === 'string'
          ? failure(result)
          : identityJson(result);
      } catch {
        return failure('p1.unavailable');
      }
    };
  }
}
