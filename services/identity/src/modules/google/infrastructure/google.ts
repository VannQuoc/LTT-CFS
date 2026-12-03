import type { SettingKey, SettingValue } from '@ltt/contracts';
import type { ServiceDatabase } from '@ltt/db-kit';
import { createGoogleIdTokenVerifier } from '@ltt/service-kit';
import type { readAuthEnv } from '../../../env.js';
import { canonicalSource } from '../../credentials/domain/trusted-source.js';
import { PgCredentialRequestLimits } from '../../credentials/infrastructure/pg-credential-request-limits.js';
import type { Sessions } from '../../sessions/application/sessions.js';
import { refreshTokens } from '../../sessions/infrastructure/refresh-tokens.js';
import { GoogleAuth } from '../application/google.js';
import type { GoogleSchoolPolicy } from '../application/google.js';
import { createGoogleOidc } from './google-oidc.js';
import { PgGoogle } from './pg-google.js';

export function createGoogle({
  db,
  env,
  limitSecret,
  sessions,
  setting,
  schools,
}: {
  db: ServiceDatabase;
  env: NonNullable<ReturnType<typeof readAuthEnv>['google']>;
  limitSecret: string;
  sessions: Pick<Sessions, 'open'>;
  setting: <K extends SettingKey>(key: K) => SettingValue<K>;
  schools: (
    userId: string | undefined,
  ) => Promise<readonly GoogleSchoolPolicy[]>;
}) {
  const store = new PgGoogle(db);
  const timeoutMs = () => setting('auth.google.timeoutMs');
  const limits = new PgCredentialRequestLimits(db, limitSecret);
  return {
    google: new GoogleAuth(
      store,
      createGoogleOidc({
        ...env,
        timeoutMs,
        verifyIdToken: createGoogleIdTokenVerifier({
          clientId: env.clientId,
          timeoutMs,
          cacheSeconds: () => setting('auth.google.jwksCacheSeconds'),
        }),
      }),
      (input) =>
        sessions.open(input, {
          maxDevices: setting('auth.session.maxDevices'),
          ttlDays: setting('auth.session.ttlDays'),
          accessTtlSeconds: setting('auth.session.accessTtlSeconds'),
        }),
      async (source) => {
        const limit = setting('auth.google.sourceLimit');
        if (
          !(await limits.take('google-start', canonicalSource(source), limit))
        )
          return limit.windowSeconds;
      },
      refreshTokens,
      {
        platformEnabled: () => setting('auth.google'),
        registrationEnabled: () => setting('auth.registration'),
        schools,
        ttlSeconds: () => setting('auth.google.flowSeconds'),
      },
    ),
    pruneExpired: () =>
      store.pruneExpired(setting('auth.throttle.cleanupBatchSize')),
  };
}
