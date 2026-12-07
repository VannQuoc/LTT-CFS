import type { ChallengeVerifier } from './password-abuse-gate.js';
import type {
  MailTransport,
  CredentialRequestLimits,
  RequestLimit,
} from './credential-mail.js';
import type { PasswordRequest } from './ports.js';
import { normalizeEmail } from '../domain/credentials.js';
import { canonicalSource } from '../domain/trusted-source.js';

export type OtpPolicy = {
  ttlMinutes: number;
  resendSeconds: number;
  maxAttempts: number;
};

export interface EmailOtpStore {
  issue(
    email: string,
    userId: string | undefined,
    policy: OtpPolicy,
  ): Promise<{ issueId: string; code: string } | undefined>;
  invalidate(email: string, issueId: string): Promise<void>;
  confirm(email: string, code: string, maxAttempts: number): Promise<boolean>;
}

type EmailVerificationPolicy = {
  enabled: (email: string) => Promise<boolean>;
  otp: () => OtpPolicy;
  turnstileEnabled: () => boolean;
  requestLimit: () => RequestLimit;
};

export class EmailVerification {
  private readonly store: EmailOtpStore;
  private readonly mail: MailTransport;
  private readonly challenges: ChallengeVerifier;
  private readonly limits: CredentialRequestLimits;
  private readonly policy: EmailVerificationPolicy;

  constructor(
    store: EmailOtpStore,
    mail: MailTransport,
    challenges: ChallengeVerifier,
    limits: CredentialRequestLimits,
    policy: EmailVerificationPolicy,
  ) {
    this.store = store;
    this.mail = mail;
    this.challenges = challenges;
    this.limits = limits;
    this.policy = policy;
  }

  // The registration bridge calls this only after it has created the account.
  async sendInitial({
    email: input,
    userId,
  }: {
    email: string;
    userId: string;
  }) {
    const email = normalizeEmail(input);
    if (!email) return 'invalid_request';
    return this.send(email, userId);
  }

  async resend(
    request: PasswordRequest,
    schedule?: (send: () => Promise<unknown>) => void,
  ) {
    const email = normalizeEmail(request.email);
    if (!email) return 'accepted';
    const source = canonicalSource(request.source);
    if (
      !(await this.limits.take(
        'otp_resend',
        source,
        this.policy.requestLimit(),
      ))
    )
      return 'accepted';
    if (
      this.policy.turnstileEnabled() &&
      (!request.challengeToken ||
        !(await this.challenges.verify(
          'otp_resend',
          request.challengeToken,
          source,
        )))
    )
      return 'challenge_required';
    if (schedule) {
      schedule(() => this.send(email));
      return 'accepted';
    }
    return this.send(email);
  }

  async confirm(inputEmail: string, code: string, inputSource: string) {
    const email = normalizeEmail(inputEmail);
    const source = canonicalSource(inputSource);
    if (
      !(await this.limits.take(
        'otp_verify',
        source,
        this.policy.requestLimit(),
      )) ||
      !email ||
      !(await this.policy.enabled(email)) ||
      !(await this.store.confirm(email, code, this.policy.otp().maxAttempts))
    )
      return 'invalid_code';
    return 'verified';
  }

  private async send(email: string, userId?: string) {
    if (!(await this.policy.enabled(email))) return 'accepted';
    const otp = await this.store.issue(email, userId, this.policy.otp());
    if (!otp) return 'accepted';
    try {
      await this.mail.send({ kind: 'email_otp', email, code: otp.code });
      return 'accepted';
    } catch {
      await this.store.invalidate(email, otp.issueId);
      return 'unavailable';
    }
  }
}
