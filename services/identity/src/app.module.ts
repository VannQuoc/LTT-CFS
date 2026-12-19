import { createPublicKey } from 'node:crypto';
import {
  identityErasureLogged,
  identityExportRequested,
  identitySessionRevoked,
  identitySignupSchoolGranted,
  identityStudentVerified,
  identityUserErased,
  p1Routes,
} from '@ltt/contracts';
import type { SettingKey } from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { ObjectStore } from '@ltt/object-store';
import {
  accessTokenPublicJwk,
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  runDurableConsumer,
  SettingsClient,
  waitBetweenRuns,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { readAuthEnv, readErasureLedgerEnv } from './env.js';
import { signupInviteHandler } from './modules/credentials/http/signup-invites.js';
import { PgSignupInvites } from './modules/credentials/infrastructure/pg-signup-invites.js';
import type { env } from './env.js';
import {
  completionConsumer,
  receiveCompletion,
} from './modules/erasure/infrastructure/nats-completions.js';
import {
  runErasureBatch,
  runErasureRetries,
} from './modules/erasure/application/erasure.js';
import { createErasureHandler } from './modules/erasure/http/routes.js';
import { PgErasure } from './modules/erasure/infrastructure/pg-erasure.js';
import {
  ledgerConsumer,
  writeLedgerEvent,
} from './modules/erasure/infrastructure/object-ledger.js';
import { exportHandlers } from './modules/exports/http/routes.js';
import { PgExports } from './modules/exports/infrastructure/pg-exports.js';
import { registerIdentityRoutes } from './http/routes.js';
import { createDirectoryHandlers } from './modules/admin/http/routes.js';
import { PgDirectory } from './modules/admin/infrastructure/pg-directory.js';
import { createPreferencesHandler } from './modules/preferences/http/routes.js';
import { PgPreferences } from './modules/preferences/infrastructure/pg-preferences.js';
import { PasswordAbuseGate } from './modules/credentials/application/password-abuse-gate.js';
import { PasswordAccounts } from './modules/credentials/application/password-accounts.js';
import { createPasswordAuthHandlers } from './modules/credentials/http/password-auth.js';
import { createCredentialRecoveryHandlers } from './modules/credentials/http/credential-recovery.js';
import { Argon2Passwords } from './modules/credentials/infrastructure/argon2-passwords.js';
import { createCredentialMailLog } from './modules/credentials/infrastructure/credential-mail-log.js';
import {
  createResendSender,
  credentialResendTransport,
} from './modules/credentials/infrastructure/credential-mail-resend.js';
import { EmailDelivery } from './modules/credentials/infrastructure/email-delivery.js';
import { createEmailHandlers } from './modules/credentials/http/email.js';
import { selectMailTransport } from './modules/credentials/infrastructure/credential-mail-transport.js';
import { createCredentialRecovery } from './modules/credentials/infrastructure/credential-recovery.js';
import { PgAuthThrottle } from './modules/credentials/infrastructure/pg-auth-throttle.js';
import { PgCredentials } from './modules/credentials/infrastructure/pg-credentials.js';
import { Turnstile } from './modules/credentials/infrastructure/turnstile.js';
import { createGoogleHandlers } from './modules/google/http/google.js';
import { createGoogle } from './modules/google/infrastructure/google.js';
import { createMfaHandlers } from './modules/mfa/http/mfa.js';
import { createMfa } from './modules/mfa/infrastructure/mfa.js';
import { Sessions } from './modules/sessions/application/sessions.js';
import { SessionDevices } from './modules/sessions/application/session-devices.js';
import { SessionRevocations } from './modules/sessions/application/session-revocations.js';
import { createSessionDeviceHandlers } from './modules/sessions/http/session-devices.js';
import { createSessionRevocationHandlers } from './modules/sessions/http/session-revocations.js';
import { createAccessSigner } from './modules/sessions/infrastructure/access-token.js';
import { PgSessions } from './modules/sessions/infrastructure/pg-sessions.js';
import { PgSessionRevocations } from './modules/sessions/infrastructure/pg-session-revocations.js';
import { createRefreshCipher } from './modules/sessions/infrastructure/refresh-cipher.js';
import { refreshTokens } from './modules/sessions/infrastructure/refresh-tokens.js';

export function createIdentityService(
  options: ReturnType<typeof env.read>,
  db: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    { reader: 'identity', appEnv: options.APP_ENV },
  );
  const setting = <K extends SettingKey>(key: K) => settings.get(key);
  const { google: googleEnv, mfaKey } = readAuthEnv(options);
  const ledgerOptions = readErasureLedgerEnv(options);
  const ledger = ledgerOptions && new ObjectStore(ledgerOptions);
  const controller = new AbortController();
  const { signal } = controller;
  const workers: Promise<void>[] = [];
  const otpJobs = new Set<Promise<unknown>>();
  const failed = () => logger.log('error', 'service.backgroundFailed');
  const scheduleOtp = (send: () => Promise<unknown>) => {
    if (otpJobs.size >= setting('auth.throttle.cleanupBatchSize')) {
      failed();
      return;
    }
    const task = send()
      .catch(failed)
      .finally(() => otpJobs.delete(task));
    otpJobs.add(task);
  };
  let workerStopped = false;
  const track = (worker: Promise<void>) => {
    workers.push(
      worker.catch(() => {
        workerStopped = true;
        failed();
      }),
    );
  };
  let nats: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  const findKey = async (kid: string) => {
    if (!keyFor) throw new Error('JWKS unavailable');
    return keyFor(kid);
  };
  const verifyService = createServiceTokenVerifier('identity', findKey);
  const issuer = 'identity';
  const audience = 'ltt';
  const kid = accessTokenPublicJwk(
    createPublicKey(options.ACCESS_SIGNING_KEY),
  ).kid;
  const verifyAccess = createAccessTokenVerifier({
    keyFor: findKey,
    issuer,
    audience,
  });
  const sessionStore = new PgSessions(db);
  const sessions = new Sessions(
    sessionStore,
    createAccessSigner({
      privateKeyPem: options.ACCESS_SIGNING_KEY,
      kid,
      issuer,
      audience,
    }),
    refreshTokens,
    createRefreshCipher(options.REFRESH_ENCRYPTION_KEY),
  );
  const sessionPolicy = () => ({
    maxDevices: setting('auth.session.maxDevices'),
    ttlDays: setting('auth.session.ttlDays'),
    accessTtlSeconds: setting('auth.session.accessTtlSeconds'),
  });
  const passwordPolicy = () => ({
    minLength: setting('auth.passwordPolicy.minLength'),
    maxBytes: setting('auth.passwordPolicy.maxBytes'),
  });
  const throttle = new PgAuthThrottle(db, options.AUTH_HASH_KEY);
  const challenges = options.TURNSTILE_SECRET
    ? new Turnstile({
        secret: options.TURNSTILE_SECRET,
        hostname: new URL(options.PUBLIC_ORIGIN).hostname,
        timeoutMs: () => setting('auth.turnstile.timeoutMs'),
      })
    : { verify: () => Promise.resolve(false) };
  const gate = new PasswordAbuseGate(throttle, challenges, () => ({
    accountChallengeFailures: setting('auth.throttle.accountChallengeFailures'),
    sourceChallengeFailures: setting('auth.throttle.sourceChallengeFailures'),
    windowSeconds: setting('auth.throttle.windowSeconds'),
    maxDelaySeconds: setting('auth.throttle.maxDelaySeconds'),
    registrationEnabled: setting('auth.registration'),
    turnstileEnabled: setting('auth.turnstile'),
  }));
  const { RESEND_API_KEY: resendKey, RESEND_FROM_EMAIL: resendFrom } = options;
  const senderAddress = () =>
    setting('email.senderAddress') ?? resendFrom ?? null;
  const maySend = (email: string) =>
    Boolean(senderAddress()) &&
    options.APP_ENV !== 'drill' &&
    (setting('ops.outboundEmail') ||
      (options.APP_ENV === 'staging' &&
        setting('email.stagingAllowlist').includes(email)));
  const emailDelivery = new EmailDelivery(db, options.AUTH_HASH_KEY, () => ({
    cap: setting('email.dailyCap'),
    reserve: setting('email.securityReserve'),
    hourly: setting('email.notification.maxPerHour'),
    ttlDays: setting('email.unsubscribe.ttlDays'),
    bypassSuppression: setting('email.security.bypassSuppression'),
    copy: setting('email.notification.copy'),
    sender: senderAddress(),
    windowSeconds: setting('email.notification.rateWindowSeconds'),
    webhookMaxRecipients: setting('email.webhook.maxRecipients'),
  }));
  const resend = resendKey
    ? createResendSender({
        apiKey: resendKey,
        from: senderAddress,
        policy: () => ({
          timeoutMs: setting('email.sendTimeoutMs'),
          retries: setting('email.sendRetries'),
          retryDelayMs: setting('email.sendRetryDelayMs'),
        }),
      })
    : undefined;
  const emailHandlers = createEmailHandlers({
    verifyService,
    key: options.AUTH_HASH_KEY,
    store: emailDelivery,
    toleranceSeconds: () => setting('email.webhook.toleranceSeconds'),
    ...(options.RESEND_WEBHOOK_SECRET && {
      secret: options.RESEND_WEBHOOK_SECRET,
    }),
    async deliver(input) {
      if (
        !resend ||
        !options.RESEND_WEBHOOK_SECRET ||
        setting('email.transport') !== 'resend'
      )
        return 'skipped';
      return emailDelivery.deliver(input, {
        origin: options.PUBLIC_ORIGIN,
        maySend,
        send: resend,
      });
    },
  });
  const mail = selectMailTransport({
    selected: () => setting('email.transport'),
    maySend,
    allowDelivery: (email, security) =>
      emailDelivery.allowCredential(email, security),
    onFailure: () => logger.log('warn', 'identity.mail.deliveryFailed'),
    log: createCredentialMailLog((event) => logger.log('info', event)),
    resend: resend
      ? credentialResendTransport(resend, {
          origin: options.PUBLIC_ORIGIN,
          hashKey: options.AUTH_HASH_KEY,
        })
      : undefined,
  });
  const passwordHasher = new Argon2Passwords(
    () => ({
      maxConcurrent: setting('auth.hash.maxConcurrent'),
      maxQueued: setting('auth.hash.maxQueued'),
      retryAfterSeconds: setting('auth.hash.retryAfterSeconds'),
    }),
    () => setting('auth.hash.argon2Cost'),
  );
  const accounts = new PasswordAccounts(
    new PgCredentials(db, (school) =>
      settings.get('auth.signupInvites.grantSchoolMembership', { school }),
    ),
    passwordHasher,
    gate,
  );
  const recovery = createCredentialRecovery({
    db,
    mail,
    passwords: passwordHasher,
    challenges,
    secret: options.AUTH_HASH_KEY,
    setting,
    emailOtpEnabled: () => Promise.resolve(setting('auth.emailOtp')),
  });
  const google =
    googleEnv &&
    createGoogle({
      db,
      env: googleEnv,
      limitSecret: options.AUTH_HASH_KEY,
      sessions,
      setting,
      async schools(userId) {
        // Existing accounts need the authoritative school policy before OIDC can continue.
        if (userId) throw new Error('Google school policy unavailable');
        return [];
      },
    });
  const mfa = createMfa({
    db,
    key: mfaKey,
    limitSecret: options.AUTH_HASH_KEY,
    setting,
  });
  const passwords = createPasswordAuthHandlers({
    accounts,
    sessions,
    verifyService,
    passwordPolicy,
    sessionPolicy,
    refreshPolicy: () => ({
      accessTtlSeconds: setting('auth.session.accessTtlSeconds'),
      'auth.session.refreshGraceSeconds': setting(
        'auth.session.refreshGraceSeconds',
      ),
    }),
    initialOtp(input) {
      scheduleOtp(() => recovery.emailVerification.sendInitial(input));
    },
  });
  const credentialRoutes = createCredentialRecoveryHandlers({
    ...recovery,
    verifyService,
    scheduleOtp,
  });
  const pageSize = () => setting('auth.session.pageSize');
  const devices = createSessionDeviceHandlers({
    devices: new SessionDevices(sessionStore),
    verifyService,
    verifyAccess,
    pageSize,
  });
  const revocations = createSessionRevocationHandlers({
    revocations: new SessionRevocations(new PgSessionRevocations(db)),
    verifyService,
    pageSize,
  });
  const googleRoutes = createGoogleHandlers({
    google: google?.google,
    verifyService,
    verifyAccess,
  });
  const mfaRoutes = createMfaHandlers({
    mfa,
    verifyService,
    verifyAccess: async (token) => {
      const actor = await verifyAccess(token);
      if (!actor) return;
      const active = await sessionStore.listDevices(actor, undefined, 1);
      if (active) return actor;
    },
  });
  const directoryRoutes = createDirectoryHandlers({
    directory: new PgDirectory(db, (email) => emailDelivery.suppressed(email)),
    mfa,
    verifyAccess,
    verifyService,
    pageSize,
  });
  const preferences = createPreferencesHandler({
    preferences: new PgPreferences(db),
    verifyAccess,
    verifyService,
    allowed: () => ({
      accents: setting('display.appearance.allowedAccents'),
      fonts: setting('display.appearance.allowedFonts'),
    }),
  });

  const exportStore =
    options.EXPORT_STORE && new ObjectStore(options.EXPORT_STORE);
  const exports =
    exportStore &&
    new PgExports(
      db,
      exportStore,
      () => ({
        requestDays: setting('identity.export.requestDays'),
        collectionHours: setting('identity.export.collectionHours'),
        retentionDays: setting('retention.dataExportDays'),
        reauthMinutes: setting('identity.export.reauthMinutes'),
        signedUrlSeconds: setting('identity.export.signedUrlSeconds'),
        retrySeconds: setting('identity.export.retrySeconds'),
        operationSeconds: setting('identity.export.operationSeconds'),
      }),
      mail,
      signal,
      options.CAMPUS_ENABLED,
      options.MESSAGING_ENABLED,
    );
  const erasure = new PgErasure(
    db,
    options.AUTH_HASH_KEY,
    undefined,
    options.MEDIA_ERASURE_ENABLED,
    options.CAMPUS_ENABLED,
    () => setting('identity.erasure.scanMultiplier'),
    options.MESSAGING_ENABLED,
  );
  const erasureHandler = createErasureHandler({
    operations: {
      GET: erasure.state,
      POST: (actor) =>
        erasure.request(
          actor,
          setting('identity.erasure.reauthMinutes'),
          setting('retention.accountErasureDelayDays'),
        ),
      DELETE: erasure.cancel,
    },
    verifyAccess,
    verifyService,
  });
  const eventSubjects = new Set<string>([
    identitySessionRevoked,
    identityExportRequested,
    identityUserErased,
    identityErasureLogged,
    identitySignupSchoolGranted,
    identityStudentVerified,
  ]);

  async function repeat(interval: () => number, work: () => Promise<void>) {
    while (!signal.aborted) {
      try {
        await work();
      } catch {
        failed();
      }
      await waitBetweenRuns(interval() * 1000, signal);
    }
  }

  return {
    routes(server) {
      registerIdentityRoutes(server, {
        ...emailHandlers,
        ...directoryRoutes,
        ...exportHandlers(exports, verifyService, verifyAccess),
        [p1Routes.erasure.path]: erasureHandler,
        [p1Routes.preferences.path]: preferences,
        '/internal/v1/auth/register': passwords.register,
        '/internal/v1/auth/signup-invites': signupInviteHandler(
          new PgSignupInvites(db),
          verifyService,
          verifyAccess,
          () => ({
            ttlHours: setting('auth.signupInvites.ttlHours'),
            userQuota: setting('auth.signupInvites.userQuota'),
            schoolQuota: setting('auth.signupInvites.schoolQuota'),
          }),
        ),
        '/internal/v1/auth/login': passwords.login,
        '/internal/v1/auth/refresh': passwords.refresh,
        '/internal/v1/auth/email/verify': credentialRoutes.verifyEmail,
        '/internal/v1/auth/email/resend': credentialRoutes.resendOtp,
        '/internal/v1/auth/password-reset':
          credentialRoutes.requestPasswordReset,
        '/internal/v1/auth/password-reset/confirm':
          credentialRoutes.confirmPasswordReset,
        '/internal/v1/auth/sessions': devices.list,
        '/internal/v1/auth/sessions/:sessionId': (
          _request,
          token,
          access,
          id,
        ) => devices.revoke(id, token, access),
        '/internal/v1/auth/revocations': revocations.list,
        '/internal/v1/auth/revocations/:sessionId': (
          _request,
          token,
          _access,
          id,
        ) => revocations.lookup(id, token),
        '/internal/v1/auth/google/start': googleRoutes.start,
        '/internal/v1/auth/google/callback': googleRoutes.callback,
        '/internal/v1/auth/google/link/start': googleRoutes.linkStart,
        '/internal/v1/auth/google/link/callback': googleRoutes.linkCallback,
        '/internal/v1/auth/mfa/totp/start': mfaRoutes.start,
        '/internal/v1/auth/mfa/totp/confirm': mfaRoutes.confirm,
        '/internal/v1/auth/mfa/verify': mfaRoutes.verify,
        '/internal/v1/auth/mfa/staff-assurance': mfaRoutes.assurance,
      });
    },
    async initialize() {
      // The release migrator applies the manifest schema before starting app tasks.
      await db.execute(
        sql`SELECT email_log.notification_copy FROM erasure_log, email_suppressions, email_webhook_receipts, email_log LIMIT 0`,
      );
      if (exports) await db.execute(sql`SELECT id FROM data_exports LIMIT 0`);
      nats = await open(true);
      keyFor = await openNatsServiceTokenKeys(nats);
      if (!(await keyFor(kid)))
        throw new Error('Access signing key absent from JWKS');
      await settings.start();
      track(
        runDurableConsumer(nats, {
          signal,
          name: completionConsumer,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS,
          failed,
          handle: (event, subject) =>
            receiveCompletion(
              erasure,
              () => logger.log('warn', 'erasure.completionIgnored'),
              event,
              subject,
            ),
        }),
      );
      if (exports) {
        track(
          runDurableConsumer(nats, {
            signal,
            name: 'identity-export-completions',
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
            handle: (event, subject) => exports.completion(event, subject),
          }),
        );
        track(
          repeat(
            () => setting('identity.export.pollSeconds'),
            () =>
              exports.maintain(setting('identity.export.batchSize'), failed),
          ),
        );
      }
      if (ledger) {
        track(
          runDurableConsumer(nats, {
            signal,
            name: ledgerConsumer,
            timeout: options.STARTUP_TIMEOUT_MS,
            // Giữ việc ghi đang lỗi trong durable để thử lại khi B2 hoạt động.
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed: () => logger.log('error', 'erasure.ledgerWriteFailed'),
            handle: (event) =>
              writeLedgerEvent(
                ledger,
                setting('identity.erasure.ledgerRetentionDays'),
                event,
              ),
          }),
        );
      } else {
        logger.log('info', 'erasure.ledgerDisabled');
      }
      const send = createEventPublisher(nats, options.STARTUP_TIMEOUT_MS);
      track(
        runOutbox(db, {
          signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          async send(event) {
            if (!eventSubjects.has(event.subject))
              throw new Error('Unknown Identity event');
            await send(event);
          },
          failed,
        }),
      );
      track(
        repeat(
          () => setting('identity.erasure.jobIntervalMinutes') * 60,
          async () => {
            await runErasureBatch(
              erasure,
              setting('identity.erasure.batchSize'),
            );
            await runErasureRetries(
              erasure,
              setting('identity.erasure.batchSize'),
              setting('identity.erasure.completionRetryMinutes'),
            );
          },
        ),
      );
      track(
        repeat(
          () => setting('auth.throttle.cleanupIntervalSeconds'),
          async () => {
            const batch = setting('auth.throttle.cleanupBatchSize');
            await throttle.pruneExpired(
              setting('auth.throttle.windowSeconds'),
              batch,
            );
            await sessionStore.pruneRefreshTokens(batch);
            await recovery.pruneExpired();
            await emailDelivery.purge(batch, setting('retention.emailLogDays'));
            await google?.pruneExpired();
          },
        ),
      );
      track(
        repeat(
          () => setting('auth.maintenance.mailPollSeconds'),
          async () => {
            await recovery.passwordReset.deliverNext();
            await recovery.deliverChangedAlert();
            await sessionStore.deliverReuseAlert(
              async ({ familyId, userId }) => {
                const [row] = await db.execute<{ email: string }>(
                  sql`SELECT email FROM users WHERE id = ${userId}`,
                );
                if (row)
                  await mail.send({
                    kind: 'session_reuse',
                    email: row.email,
                    deliveryId: familyId,
                  });
              },
              setting('auth.passwordReset.alertRetrySeconds'),
            );
          },
        ),
      );
    },
    async isReady() {
      if (!settings.ready || !nats || nats.isClosed() || workerStopped)
        return false;
      await db.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all([...workers, ...otpJobs]);
      settings.stop();
    },
    async close() {
      ledger?.close();
      exportStore?.close();
      try {
        await nats?.close();
      } finally {
        await db.close();
      }
    },
  };
}
