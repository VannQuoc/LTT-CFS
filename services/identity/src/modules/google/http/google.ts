import { identityGoogleCallback, identityGoogleStart } from '@ltt/contracts';
import type { InternalRoute } from '@ltt/contracts';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  authorizedCaller,
  identityEmpty,
  identityFailure,
  identityJson,
} from '../../sessions/http/internal-auth.js';
import type { VerifyService } from '../../sessions/http/internal-auth.js';
import type { GoogleAuth } from '../application/google.js';

export function createGoogleHandlers({
  google,
  verifyService,
  verifyAccess,
}: {
  google: GoogleAuth | undefined;
  verifyService: VerifyService;
  verifyAccess: (token: string) => Promise<SessionActor | undefined>;
}) {
  function handler(
    path: Extract<InternalRoute, { path: string }>['path'],
    link: boolean,
    run: (
      auth: GoogleAuth,
      body: unknown,
      actor?: SessionActor,
    ) => Promise<Response>,
  ) {
    return async (
      request: Request,
      serviceToken: string,
      accessToken?: string,
    ) => {
      try {
        if (
          !(await authorizedCaller(verifyService, serviceToken, {
            method: 'POST',
            path,
          }))
        )
          return identityFailure('identity.invalid_session');
        const actor =
          link && accessToken ? await verifyAccess(accessToken) : undefined;
        if (link && !actor) return identityFailure('identity.invalid_session');
        if (!google) return identityFailure('identity.google_disabled');
        return await run(
          google,
          await request.json().catch(() => undefined),
          actor,
        );
      } catch {
        return identityFailure('identity.unavailable');
      }
    };
  }

  async function start(auth: GoogleAuth, body: unknown, actor?: SessionActor) {
    const input = identityGoogleStart.safeParse(body);
    if (!input.success) return identityFailure('identity.invalid_request');
    const result = await auth.start(input.data.source, actor);
    if (result.code === 'started') {
      const { url, browser, ttlSeconds } = result;
      return identityJson({ url, browser, ttlSeconds });
    }
    const response = identityFailure(`identity.${result.code}`);
    if (result.code === 'rate_limited')
      response.headers.set('retry-after', String(result.retryAfterSeconds));
    return response;
  }

  async function finish(auth: GoogleAuth, body: unknown, actor?: SessionActor) {
    const input = identityGoogleCallback.safeParse(body);
    if (!input.success) return identityFailure('identity.invalid_request');
    const result = await auth.finish(input.data, actor);
    if (result.code === 'linked') return identityEmpty();
    if (result.code === 'authenticated') {
      const { accessToken, expiresInSeconds, refreshToken, refreshExpiresAt } =
        result.issued;
      return identityJson({
        accessToken,
        expiresInSeconds,
        refreshToken,
        refreshExpiresAt: refreshExpiresAt.toISOString(),
      });
    }
    if (result.code === 'google_school_disabled')
      return identityFailure(
        'identity.google_school_disabled',
        'Trường của bạn đã tắt đăng nhập bằng Google. Dùng email và mật khẩu, hoặc bấm Quên mật khẩu để đặt mật khẩu.',
      );
    if (result.code === 'ownership_required')
      return identityFailure(
        'identity.ownership_required',
        'Đăng nhập vào tài khoản hiện có bằng mật khẩu, sau đó liên kết Google.',
      );
    return identityFailure(`identity.${result.code}`);
  }

  return {
    start: handler('/internal/v1/auth/google/start', false, start),
    callback: handler('/internal/v1/auth/google/callback', false, finish),
    linkStart: handler('/internal/v1/auth/google/link/start', true, start),
    linkCallback: handler(
      '/internal/v1/auth/google/link/callback',
      true,
      finish,
    ),
  };
}
