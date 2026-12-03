import { canonicalSource } from '../domain/trusted-source.js';
import type { PasswordGate, PasswordRequest } from './ports.js';

export type ThrottlePolicy = Readonly<{
  accountChallengeFailures: number;
  sourceChallengeFailures: number;
  windowSeconds: number;
  maxDelaySeconds: number;
}>;

type Attempt = Pick<PasswordRequest, 'email' | 'source'>;
export interface AuthThrottle {
  read(
    attempt: Attempt,
    windowSeconds: number,
  ): Promise<{
    accountFailures: number;
    sourceFailures: number;
    retryAfterSeconds: number;
  }>;
  increment(attempt: Attempt, policy: ThrottlePolicy): Promise<void>;
}

type Action =
  Parameters<PasswordGate['check']>[0] | 'otp_resend' | 'password_reset';
export interface ChallengeVerifier {
  verify(action: Action, token: string, source: string): Promise<boolean>;
}

type AbusePolicy = ThrottlePolicy & {
  registrationEnabled: boolean;
  turnstileEnabled: boolean;
};

export class PasswordAbuseGate implements PasswordGate {
  readonly #throttle: AuthThrottle;
  readonly #challenges: ChallengeVerifier;
  readonly #policy: () => AbusePolicy;

  constructor(
    throttle: AuthThrottle,
    challenges: ChallengeVerifier,
    policy: () => AbusePolicy,
  ) {
    this.#throttle = throttle;
    this.#challenges = challenges;
    this.#policy = policy;
  }

  async check(
    action: Parameters<PasswordGate['check']>[0],
    request: PasswordRequest,
  ): ReturnType<PasswordGate['check']> {
    const policy = this.#policy();
    if (action === 'register' && !policy.registrationEnabled) {
      return { ok: false, code: 'registration_disabled' };
    }
    const source = canonicalSource(request.source);
    let needsChallenge = action === 'register';
    if (action === 'login') {
      const state = await this.#throttle.read(
        { email: request.email, source },
        policy.windowSeconds,
      );
      if (state.retryAfterSeconds > 0) {
        return {
          ok: false,
          code: 'rate_limited',
          retryAfterSeconds: state.retryAfterSeconds,
        };
      }
      needsChallenge =
        state.accountFailures >= policy.accountChallengeFailures ||
        state.sourceFailures >= policy.sourceChallengeFailures;
    }

    if (
      needsChallenge &&
      policy.turnstileEnabled &&
      (!request.challengeToken ||
        !(await this.#challenges.verify(
          action,
          request.challengeToken,
          source,
        )))
    ) {
      return { ok: false, code: 'challenge_required' };
    }
    return { ok: true };
  }

  async recordFailure({ email, source }: PasswordRequest) {
    await this.#throttle.increment(
      { email, source: canonicalSource(source) },
      this.#policy(),
    );
  }
}
