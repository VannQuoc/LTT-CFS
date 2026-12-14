import { identityRevocationStatus } from '@ltt/contracts';
import {
  createAccessTokenVerifier,
  createNatsConnector,
  createServiceTokenSigner,
  createValkeyClient,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  openNatsSessionRevocations,
  SettingsClient,
  waitBetweenRuns,
} from '@ltt/service-kit';
import type { createLogger } from '@ltt/service-kit';
import { createGatewayAuthentication } from './authentication.js';
import type { env } from './env.js';
import { createInternalHttp } from './internal-http.js';
import {
  createPermissionCache,
  subscribePermissionChanges,
} from './permission-cache.js';
import { createGatewayRateLimit, readGatewayRates } from './rate-limit.js';
import { takeValkeyQuota } from './valkey-rate-limit.js';

const revocations = {
  method: 'GET',
  path: '/internal/v1/auth/revocations',
} as const;
const revocation = {
  method: 'GET',
  path: '/internal/v1/auth/revocations/:sessionId',
} as const;

export function createAuthRuntime(
  options: ReturnType<typeof env.read>,
  logger: ReturnType<typeof createLogger>,
) {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    { reader: 'gateway', appEnv: options.APP_ENV },
  );
  let valkey: ReturnType<typeof createValkeyClient> | undefined;
  let maxLocalKeys = settings.get('ratelimit.gateway.localMaxKeys');
  const rateLimit = createGatewayRateLimit({
    rates: () => readGatewayRates(settings),
    maxLocalKeys: () => maxLocalKeys,
    distributed: (keys, rates, periods) =>
      valkey
        ? takeValkeyQuota(valkey, keys, rates, periods)
        : Promise.resolve(0),
  });
  const call = createInternalHttp({
    origins: new Map([
      ['identity', options.IDENTITY_ORIGIN],
      [
        'notification',
        options.NOTIFICATION_ORIGIN ?? 'http://notification:3000',
      ],
      ['media', options.MEDIA_ORIGIN ?? 'http://media:3000'],
      ['campus', options.CAMPUS_ORIGIN ?? 'http://campus:3000'],
      ['moderation', options.MODERATION_ORIGIN ?? 'http://moderation:3000'],
      ['messaging', options.MESSAGING_ORIGIN ?? 'http://messaging:3000'],
      ['realtime', options.REALTIME_ORIGIN ?? 'http://realtime:3000'],
      ['settings', options.SETTINGS_ORIGIN ?? 'http://settings:3000'],
      ['content', options.CONTENT_ORIGIN ?? 'http://content:3000'],
      ['community', options.COMMUNITY_ORIGIN ?? 'http://community:3000'],
    ]),
    sign: createServiceTokenSigner('gateway', options.SERVICE_SIGNING_KEY),
    timeoutMs: () => settings.get('ops.gateway.upstreamTimeoutMs'),
  });
  const permissions = createPermissionCache({
    call,
    ttlMs: () => settings.get('community.permissions.gatewayTtlMs'),
    maxEntries: () => settings.get('community.permissions.gatewayMaxEntries'),
    refreshAttempts: () =>
      settings.get('community.permissions.gatewayRefreshAttempts'),
  });
  const maxLagMs = () =>
    settings.get('auth.session.revocationMaxLagSeconds') * 1000;
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  const controller = new AbortController();
  const { signal } = controller;
  let worker: Promise<void> | undefined;
  const auth = createGatewayAuthentication({
    verify: createAccessTokenVerifier({
      keyFor: (kid) => {
        if (!keyFor) throw new Error('Nguồn JWKS chưa sẵn sàng.');
        return keyFor(kid);
      },
      issuer: 'identity',
      audience: 'ltt',
    }),
    list: async (cursor) => {
      const response = await call(
        'identity',
        revocations,
        cursor === undefined ? {} : { cursor },
      );
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Không tải được snapshot thu hồi.');
      }
      return response.json();
    },
    lookup: async (sessionId) => {
      const response = await call('identity', revocation, { sessionId });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Không tra được trạng thái thu hồi phiên.');
      }
      return identityRevocationStatus.parse(await response.json()).revoked;
    },
    maxLagMs,
  });

  const openConsumer = (nc: NonNullable<typeof connection>) =>
    openNatsSessionRevocations(
      nc,
      options.REVOCATION_DURABLE,
      options.STARTUP_TIMEOUT_MS,
    );

  async function consume(
    nc: NonNullable<typeof connection>,
    initial: Awaited<ReturnType<typeof openConsumer>>,
  ) {
    let source: typeof initial | undefined = initial;
    while (!signal.aborted) {
      try {
        if (!source) {
          source = await openConsumer(nc);
          await auth.hydrate();
        }
        await source.run({
          signal,
          heartbeatMs: Math.min(
            Math.floor(maxLagMs() / 2),
            Math.max(
              settings.get('auth.session.revocationHeartbeatFloorMs'),
              Math.floor(maxLagMs() / 4),
            ),
          ),
          handle: auth.handle,
          caughtUp: auth.caughtUp,
          stale: auth.stale,
        });
      } catch {
        if (signal.aborted) break;
        logger.log('warn', 'service.backgroundFailed');
      } finally {
        auth.stale();
        source = undefined;
      }
      if (!signal.aborted)
        await waitBetweenRuns(
          settings.get('auth.session.revocationReconnectMs'),
          signal,
        );
    }
  }

  return {
    call,
    authenticate: auth.authenticate,
    rateLimit,
    webhookMaxBodyBytes: () => settings.get('email.webhook.maxBodyBytes'),
    permissions,
    async initialize() {
      await settings.start();
      maxLocalKeys = settings.get('ratelimit.gateway.localMaxKeys');
      connection = await open(true);
      await subscribePermissionChanges(connection, permissions, () =>
        logger.log('warn', 'service.backgroundFailed'),
      );
      keyFor = await openNatsServiceTokenKeys(connection);
      const consumer = await openConsumer(connection);
      await auth.hydrate();
      worker = consume(connection, consumer);
      const valkeyTimeoutMs = settings.get('ratelimit.gateway.valkeyTimeoutMs');
      valkey = createValkeyClient(options, {
        commandTimeout: valkeyTimeoutMs,
        socketTimeout: valkeyTimeoutMs,
        maxRetriesPerRequest: 0,
        autoResendUnfulfilledCommands: false,
      });
      void valkey.connect().catch(() => {
        // ioredis reconnects in the background. The local limit stays active.
      });
    },
    async isReady() {
      return (
        settings.ready && auth.ready && !!connection && !connection.isClosed()
      );
    },
    async stop() {
      controller.abort();
      settings.stop();
    },
    async close() {
      valkey?.disconnect();
      await connection?.close();
      await worker;
    },
  };
}
