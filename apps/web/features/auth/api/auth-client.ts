import {
  identityAccess,
  identityProblem,
  identitySessionList,
} from '@ltt/contracts';
import type { z } from 'zod';
import type { LoginForm, RegisterForm } from '../model/schemas';

/**
 * Đường công khai của gateway cho xác thực. Cookie refresh chỉ gửi tới đúng tiền tố
 * này (Plan 3 §4.2, Plan 2 §12), nên mọi lời gọi xác thực đi qua đây.
 */
export const authBasePath = '/api/v1/auth';

export type AuthFailure = {
  /** Mã lỗi lấy thẳng từ contracts để web không lệch khi identity thêm mã mới. */
  code: z.infer<typeof identityProblem>['code'] | 'network' | 'unknown';
  retryAfterSeconds?: number;
};

export type AuthResult<T> =
  { ok: true; value: T } | { ok: false; failure: AuthFailure };

type Fetch = typeof fetch;

export type Access = z.infer<typeof identityAccess>;
export type SessionPage = z.infer<typeof identitySessionList>;

export function createAuthClient(request: Fetch = fetch) {
  // Mặc định không gửi cookie: chỉ đăng nhập (nhận cookie) và refresh (gửi cookie)
  // cần tới refresh cookie (Plan 3 §4.2).
  async function send(path: string, init: RequestInit) {
    try {
      return await request(`${authBasePath}${path}`, {
        credentials: 'omit',
        cache: 'no-store',
        ...init,
      });
    } catch {
      return undefined;
    }
  }

  function post(path: string, body: unknown, credentials?: RequestCredentials) {
    return send(path, {
      ...(credentials && { credentials }),
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  function bearer(accessToken: string) {
    return { authorization: `Bearer ${accessToken}` };
  }

  async function parseAccess(
    response: Response | undefined,
  ): Promise<AuthResult<Access>> {
    if (!response) return { ok: false, failure: { code: 'network' } };
    if (!response.ok) return { ok: false, failure: await toFailure(response) };
    const parsed = identityAccess.safeParse(await readJson(response));
    return parsed.success
      ? { ok: true, value: parsed.data }
      : { ok: false, failure: { code: 'unknown' } };
  }

  return {
    async register(
      form: RegisterForm,
      challengeToken?: string,
    ): Promise<AuthResult<null>> {
      const response = await post('/register', { ...form, challengeToken });
      if (!response) return { ok: false, failure: { code: 'network' } };
      // Đăng ký mới và email đã có đều trả 202 (chống dò tài khoản).
      if (response.status === 202) return { ok: true, value: null };
      return { ok: false, failure: await toFailure(response) };
    },

    /**
     * Xin thư đặt lại mật khẩu. Email có hay không có tài khoản đều trả 202 để không
     * lộ ai đã đăng ký; thư chứa liên kết /reset-password#token=… (Identity).
     */
    async requestPasswordReset(
      email: string,
      challengeToken?: string,
    ): Promise<AuthResult<null>> {
      const response = await post('/password-reset', { email, challengeToken });
      if (!response) return { ok: false, failure: { code: 'network' } };
      if (response.ok) return { ok: true, value: null };
      return { ok: false, failure: await toFailure(response) };
    },

    async confirmPasswordReset(
      token: string,
      password: string,
    ): Promise<AuthResult<null>> {
      const response = await post('/password-reset/confirm', {
        token,
        password,
      });
      if (!response) return { ok: false, failure: { code: 'network' } };
      if (response.ok) return { ok: true, value: null };
      return { ok: false, failure: await toFailure(response) };
    },

    async login(
      form: LoginForm,
      device: string,
      challengeToken?: string,
    ): Promise<AuthResult<Access>> {
      return parseAccess(
        await post(
          '/login',
          { ...form, device, challengeToken },
          'same-origin',
        ),
      );
    },

    /** Làm mới bằng cookie `__Secure-rt`; trình duyệt tự gửi, JS không đọc được cookie. */
    async refresh(): Promise<AuthResult<Access>> {
      return parseAccess(
        await send('/refresh', {
          method: 'POST',
          credentials: 'same-origin',
        }),
      );
    },

    async listSessions(
      accessToken: string,
      cursor?: string,
    ): Promise<AuthResult<SessionPage>> {
      const query = cursor ? `?${new URLSearchParams({ cursor })}` : '';
      const response = await send(`/sessions${query}`, {
        headers: bearer(accessToken),
      });
      if (!response) return { ok: false, failure: { code: 'network' } };
      if (!response.ok)
        return { ok: false, failure: await toFailure(response) };
      const parsed = identitySessionList.safeParse(await readJson(response));
      return parsed.success
        ? { ok: true, value: parsed.data }
        : { ok: false, failure: { code: 'unknown' } };
    },

    async revokeSession(
      accessToken: string,
      sessionId: string,
    ): Promise<AuthResult<null>> {
      const response = await send(
        `/sessions/${encodeURIComponent(sessionId)}`,
        { method: 'DELETE', headers: bearer(accessToken) },
      );
      if (!response) return { ok: false, failure: { code: 'network' } };
      if (response.ok) return { ok: true, value: null };
      return { ok: false, failure: await toFailure(response) };
    },
  };
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function toFailure(response: Response): Promise<AuthFailure> {
  const problem = identityProblem.safeParse(await readJson(response));
  const retryAfter = Number.parseInt(
    response.headers.get('retry-after') ?? '',
    10,
  );
  const retryAfterSeconds =
    Number.isSafeInteger(retryAfter) && retryAfter > 0 ? retryAfter : undefined;
  if (!problem.success) {
    return {
      code: response.status >= 500 ? 'identity.unavailable' : 'unknown',
      retryAfterSeconds,
    };
  }
  return { code: problem.data.code, retryAfterSeconds };
}
