import type { SettingKey, SettingValue } from '@ltt/contracts';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { MailTransport } from '../application/credential-mail.js';
import { EmailVerification } from '../application/email-verification.js';
import type { ChallengeVerifier } from '../application/password-abuse-gate.js';
import { PasswordReset } from '../application/password-reset.js';
import type { PasswordHasher } from '../application/ports.js';
import { PgCredentialRequestLimits } from './pg-credential-request-limits.js';
import { PgEmailOtps } from './pg-email-otps.js';
import { PgPasswordResets } from './pg-password-resets.js';

export function createCredentialRecovery({
  db,
  mail,
  passwords,
  challenges,
  secret,
  setting,
  emailOtpEnabled,
}: {
  db: ServiceDatabase;
  mail: MailTransport;
  passwords: PasswordHasher;
  challenges: ChallengeVerifier;
  secret: string;
  setting: <K extends SettingKey>(key: K) => SettingValue<K>;
  // Resolves the effective auth.emailOtp feature for the account's trusted school scope.
  emailOtpEnabled: (email: string) => Promise<boolean>;
}) {
  const limits = new PgCredentialRequestLimits(db, secret);
  const resets = new PgPasswordResets(db, secret);
  const otps = new PgEmailOtps(db, secret);
  const turnstileEnabled = () => setting('auth.turnstile');
  return {
    emailVerification: new EmailVerification(otps, mail, challenges, limits, {
      enabled: emailOtpEnabled,
      turnstileEnabled,
      otp: () => ({
        ttlMinutes: setting('auth.otp.ttlMinutes'),
        resendSeconds: setting('auth.otp.resendSeconds'),
        maxAttempts: setting('auth.otp.maxAttempts'),
      }),
      requestLimit: () => setting('auth.otp.sourceLimit'),
    }),
    passwordReset: new PasswordReset(
      resets,
      mail,
      passwords,
      challenges,
      limits,
      {
        turnstileEnabled,
        ttlMinutes: () => setting('auth.passwordReset.ttlMinutes'),
        resendSeconds: () => setting('auth.passwordReset.resendSeconds'),
        accountMaxRequests: () =>
          setting('auth.passwordReset.accountMaxRequests'),
        requestLimit: () => setting('auth.passwordReset.sourceLimit'),
        password: () => ({
          minLength: setting('auth.passwordPolicy.minLength'),
          maxBytes: setting('auth.passwordPolicy.maxBytes'),
        }),
      },
    ),
    deliverChangedAlert: () =>
      resets.deliverChangedAlert(
        mail,
        setting('auth.passwordReset.alertRetrySeconds'),
      ),
    async pruneExpired() {
      const batchSize = setting('auth.throttle.cleanupBatchSize');
      const retentionDays = setting('retention.usedVerificationDays');
      await limits.pruneExpired(batchSize);
      await otps.pruneExpired(retentionDays, batchSize);
      await resets.pruneExpired(retentionDays, batchSize);
    },
  };
}
