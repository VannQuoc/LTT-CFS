import { identityProblems } from '@ltt/contracts';
import type { RefreshResult } from '../application/sessions.js';
import { validRefreshToken } from '../domain/refresh-token.js';

const name = '__Secure-rt';

function readCookie(header: string | null) {
  let token: string | undefined;
  for (const segment of header?.split(';') ?? []) {
    const [key, value, extra] = segment.trim().split('=');
    if (key !== name) continue;
    if (token || extra !== undefined || !value || !validRefreshToken(value))
      return;
    token = value;
  }
  return token;
}

export function refreshCookie(token: string, expiresAt: Date) {
  if (!validRefreshToken(token)) throw new Error('Refresh token không hợp lệ.');
  return `${name}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Expires=${expiresAt.toUTCString()}`;
}

function problem(code: 'identity.invalid_session' | 'identity.unavailable') {
  const status = identityProblems[code];
  return Response.json(
    {
      type: 'about:blank',
      title:
        status === 401
          ? 'Phiên không hợp lệ'
          : 'Dịch vụ tạm thời không khả dụng',
      status,
      code,
    },
    {
      status,
      headers: {
        'content-type': 'application/problem+json',
        'cache-control': 'no-store',
      },
    },
  );
}

// The browser-facing route supplies the trusted public origin and the internal refresh call.
export function createRefreshHandler(
  publicOrigin: string,
  refresh: (token: string) => Promise<RefreshResult>,
) {
  const url = new URL(publicOrigin);
  if (url.origin !== publicOrigin || url.protocol !== 'https:') {
    throw new Error('Origin của ứng dụng phải là HTTPS.');
  }
  return async (request: Request) => {
    if (request.method !== 'POST') {
      return new Response(null, {
        status: 405,
        headers: { allow: 'POST', 'cache-control': 'no-store' },
      });
    }
    if (request.headers.get('origin') !== publicOrigin) {
      return problem('identity.invalid_session');
    }
    const token = readCookie(request.headers.get('cookie'));
    if (!token) return problem('identity.invalid_session');

    try {
      const result = await refresh(token);
      if (!result.ok) return problem(`identity.${result.code}`);
      return Response.json(
        {
          accessToken: result.accessToken,
          expiresInSeconds: result.expiresInSeconds,
        },
        {
          headers: {
            'cache-control': 'no-store',
            'set-cookie': refreshCookie(
              result.refreshToken,
              result.refreshExpiresAt,
            ),
          },
        },
      );
    } catch {
      return problem('identity.unavailable');
    }
  };
}
