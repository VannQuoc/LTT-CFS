import { randomBytes } from 'node:crypto';
import type { SettingKey, SettingValue } from '@ltt/contracts';
import type { ServiceDatabase } from '@ltt/db-kit';
import { PgCredentialRequestLimits } from '../../credentials/infrastructure/pg-credential-request-limits.js';
import { createRefreshCipher } from '../../sessions/infrastructure/refresh-cipher.js';
import { refreshTokens } from '../../sessions/infrastructure/refresh-tokens.js';
import { Mfa } from '../application/mfa.js';
import { PgMfa } from './pg-mfa.js';
import { base32, matchTotp } from './totp.js';

export function createMfa({
  db,
  key,
  limitSecret,
  setting,
}: {
  db: ServiceDatabase;
  key: Buffer;
  limitSecret: string;
  setting: <K extends SettingKey>(key: K) => SettingValue<K>;
}) {
  const cipher = createRefreshCipher(key);
  const limits = new PgCredentialRequestLimits(db, limitSecret);
  return new Mfa(
    new PgMfa(db),
    {
      newFactor(userId) {
        const secret = randomBytes(20);
        return {
          secret: base32(secret),
          secretEnc: cipher.seal(secret.toString('base64url'), userId),
        };
      },
      counter(userId, factor, code, now, windowSteps) {
        const secret = Buffer.from(
          cipher.open(factor.secretEnc, userId),
          'base64url',
        );
        return matchTotp(code, secret, { ...factor, now }, windowSteps);
      },
      newCode: () => randomBytes(16).toString('base64url'),
      hashCode: refreshTokens.hash,
    },
    (action, userId) =>
      limits.take(action, userId, setting('auth.mfa.attemptLimit')),
    () => ({
      ...setting('auth.mfa.totp'),
      enrollmentSeconds: setting('auth.mfa.enrollmentSeconds'),
      recoveryCodeCount: setting('auth.mfa.recoveryCodeCount'),
      reauthMinutes: setting('auth.staffReauthMinutes'),
      requiredForStaff: setting('auth.mfa.requiredForStaff'),
    }),
  );
}
