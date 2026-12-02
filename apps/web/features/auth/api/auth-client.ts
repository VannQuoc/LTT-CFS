import { identityAccess, identityProblem } from '@ltt/contracts';
import type { LoginForm, RegisterForm } from '../model/schemas';

/**
 * Đường công khai của gateway cho xác thực. Cookie refresh chỉ gửi tới đúng tiền tố
 * này (Plan 3 §4.2, Plan 2 §12), nên mọi lời gọi xác thực đi qua đây.
 */
export const authBasePath = '/api/v1/auth';

export type AuthFailure = {
  code:
    | 'identity.invalid_request'
    | 'identity.invalid_credentials'
    | 'identity.invalid_session'
    | 'identity.invalid_code'
    | 'identity.invalid_reset_token'
    | 'identity.registration_disabled'
    | 'identity.challenge_required'
    | 'identity.session_not_found'
    | 'identity.rate_limited'
    | 'identity.hash_busy'
    | 'identity.unavailable'
    | 'network'
    | 'unknown';
  retryAfterSeconds?: number;
};

export type AuthResult<T> =
  { ok: true; value: T } | { ok: false; failure: AuthFailure };

type Fetch = typeof fetch;

export function createAuthClient(request: Fetch = fetch) {
  async function post(path: string, body: unknown) {
    try {
      return await request(`${authBasePath}${path}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      return undefined;
    }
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

    async login(
      form: LoginForm,
      device: string,
      challengeToken?: string,
    ): Promise<AuthResult<{ accessToken: string; expiresInSeconds: number }>> {
      const response = await post('/login', {
        ...form,
        device,
        challengeToken,
      });
      if (!response) return { ok: false, failure: { code: 'network' } };
      if (response.ok) {
        const parsed = identityAccess.safeParse(await readJson(response));
        return parsed.success
          ? { ok: true, value: parsed.data }
          : { ok: false, failure: { code: 'unknown' } };
      }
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
