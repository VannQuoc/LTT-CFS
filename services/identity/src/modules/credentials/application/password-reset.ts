import { normalizeEmail, validPasswordSize } from '../domain/credentials.js';
import type { PasswordPolicy } from '../domain/credentials.js';
import { splitResetToken } from '../domain/reset-token.js';
import type { ResetToken } from '../domain/reset-token.js';
import { canonicalSource } from '../domain/trusted-source.js';
import type {
  MailTransport,
  CredentialRequestLimits,
  RequestLimit,
} from './credential-mail.js';
import type { ChallengeVerifier } from './password-abuse-gate.js';
import { PasswordHashBusy } from './ports.js';
import type { PasswordHasher, PasswordRequest } from './ports.js';

export interface PasswordResetStore {
  queue(email: string, ttlMinutes: number): Promise<void>;
  issueNext(
    ttlMinutes: number,
  ): Promise<{ email: string; token: string; googleOnly: boolean } | undefined>;
  invalidate(token: ResetToken): Promise<void>;
  canConfirm(token: ResetToken): Promise<boolean>;
  confirm(token: ResetToken, passwordHash: string): Promise<boolean>;
}

type PasswordResetPolicy = {
  ttlMinutes: () => number;
  requestLimit: () => RequestLimit;
  resendSeconds: () => number;
  accountMaxRequests: () => number;
  turnstileEnabled: () => boolean;
  password: () => PasswordPolicy;
};

export class PasswordReset {
  private readonly store: PasswordResetStore;
  private readonly mail: MailTransport;
  private readonly hasher: PasswordHasher;
  private readonly challenges: ChallengeVerifier;
  private readonly limits: CredentialRequestLimits;
  private readonly policy: PasswordResetPolicy;

  constructor(
    store: PasswordResetStore,
    mail: MailTransport,
    hasher: PasswordHasher,
    challenges: ChallengeVerifier,
    limits: CredentialRequestLimits,
    policy: PasswordResetPolicy,
  ) {
    this.store = store;
    this.mail = mail;
    this.hasher = hasher;
    this.challenges = challenges;
    this.limits = limits;
    this.policy = policy;
  }

  async request(request: PasswordRequest) {
    const source = canonicalSource(request.source);
    if (
      !(await this.limits.take(
        'password_reset',
        `source:${source}`,
        this.policy.requestLimit(),
      ))
    )
      return 'accepted';
    if (
      this.policy.turnstileEnabled() &&
      (!request.challengeToken ||
        !(await this.challenges.verify(
          'password_reset',
          request.challengeToken,
          source,
        )))
    )
      return 'challenge_required';

    const email = normalizeEmail(request.email);
    if (
      email &&
      (await this.limits.take('password_reset', `account:${email}`, {
        maxRequests: this.policy.accountMaxRequests(),
        windowSeconds: this.policy.resendSeconds(),
      }))
    )
      await this.store.queue(email, this.policy.ttlMinutes());
    return 'accepted';
  }

  async deliverNext() {
    const reset = await this.store.issueNext(this.policy.ttlMinutes());
    if (!reset) return 'idle';
    try {
      await this.mail.send({ kind: 'password_reset', ...reset });
      return 'sent';
    } catch {
      const token = splitResetToken(reset.token);
      if (token) await this.store.invalidate(token);
      return 'unavailable';
    }
  }

  async confirm(input: { token: string; password: string; source: string }) {
    const source = canonicalSource(input.source);
    const token = splitResetToken(input.token);
    const { minLength, maxBytes } = this.policy.password();
    if (
      !validPasswordSize(input.password, maxBytes) ||
      [...input.password].length < minLength
    ) {
      return { code: 'invalid_request' } as const;
    }
    if (
      !(await this.limits.take(
        'password_reset_confirm',
        source,
        this.policy.requestLimit(),
      )) ||
      !token ||
      !(await this.store.canConfirm(token))
    )
      return { code: 'invalid_reset_token' } as const;
    try {
      const passwordHash = await this.hasher.hash(input.password);
      return {
        code: (await this.store.confirm(token, passwordHash))
          ? 'changed'
          : 'invalid_reset_token',
      } as const;
    } catch (error) {
      if (error instanceof PasswordHashBusy) {
        return {
          code: 'hash_busy',
          retryAfterSeconds: error.retryAfterSeconds,
        } as const;
      }
      throw error;
    }
  }
}
