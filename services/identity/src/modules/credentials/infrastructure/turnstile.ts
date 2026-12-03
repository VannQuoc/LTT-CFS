import type { ChallengeVerifier } from '../application/password-abuse-gate.js';

const siteverify = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

type TurnstileOptions = Readonly<{
  secret: string;
  hostname: string;
  timeoutMs: () => number;
}>;

export class Turnstile implements ChallengeVerifier {
  readonly #options: TurnstileOptions;
  readonly #request: typeof fetch;

  constructor(options: TurnstileOptions, request: typeof fetch = fetch) {
    if (!options.secret || !options.hostname) {
      throw new Error('Thiếu cấu hình xác minh Turnstile.');
    }
    this.#options = options;
    this.#request = request;
  }

  async verify(
    action: Parameters<ChallengeVerifier['verify']>[0],
    token: string,
    source: string,
  ) {
    if (!token || token.length > 2048) return false;
    const response = await this.#request(siteverify, {
      method: 'POST',
      body: new URLSearchParams({
        secret: this.#options.secret,
        response: token,
        remoteip: source,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(this.#options.timeoutMs()),
    });
    if (!response.ok) throw new Error('Turnstile không khả dụng.');
    const data: unknown = await response.json();
    if (!data || typeof data !== 'object' || !('success' in data)) {
      throw new Error('Phản hồi Turnstile không hợp lệ.');
    }
    return (
      data.success === true &&
      'action' in data &&
      data.action === action &&
      'hostname' in data &&
      data.hostname === this.#options.hostname
    );
  }
}
