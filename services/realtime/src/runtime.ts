import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import {
  identityRevocationStatus,
  identitySessionRevoked,
  identitySessionRevokedEvent,
  internalRoutes,
  messagingEventPayload,
  messagingNotificationRecipients,
  messagingNotificationResult,
  messagingSubjects,
  realtimeEventAudience,
  realtimeEventAudienceRoute,
  p1Failure,
  realtimeOfflineSubject,
  realtimePresenceRoute,
  realtimeRoutes,
  realtimeTypingAudienceRoute,
  realtimeTypingFrame,
  realtimeUsers,
} from '@ltt/contracts';
import {
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  createValkeyClient,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  openNatsUserPreferences,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from './env.js';
import { SessionHub } from './session-hub.js';
import { createTickets } from './tickets.js';
import { openWebSocket } from './ws.js';

const name = 'realtime';
const second = 1000;
const kib = 1024;
const leaseKey = (id: string) => `realtime:live:${id}`;
const subject = (id: string) => `rt.user.${id}`;
type Connect = ReturnType<typeof createNatsConnector>;
type Connection = Awaited<ReturnType<Connect>>;
type JsonSchema<T> = z.ZodType<T>;
const revocation = {
  method: 'GET',
  path: '/internal/v1/auth/revocations/:sessionId',
  target: 'identity',
} as const;

function eventId(message: string, recipient: string) {
  const hash = createHash('sha256')
    .update(`${message}:${recipient}`)
    .digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function createRealtimeService(
  options: ReturnType<typeof env.read>,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const redis = createValkeyClient(options);
  const abort = new AbortController();
  const { signal } = abort;
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: name,
      appEnv: options.APP_ENV,
      warn: (code) => logger.log('warn', code),
    },
  );
  const failed = () => logger.log('warn', 'service.backgroundFailed');
  const sign = createServiceTokenSigner(name, options.SERVICE_SIGNING_KEY);
  let nc: Connection | undefined;
  let keys: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let preferences:
    Awaited<ReturnType<typeof openNatsUserPreferences>> | undefined;
  let stopWs: (() => void) | undefined;
  let healthy = false;
  const workers: Promise<unknown>[] = [];
  const subscriptions = new Map<string, ReturnType<Connection['subscribe']>>();
  const enabled = () =>
    healthy && redis.status === 'ready' && settings.get('release.realtime');
  const origins = {
    identity: options.IDENTITY_ORIGIN ?? 'http://identity:3000',
    messaging: options.MESSAGING_ORIGIN ?? 'http://messaging:3000',
    community: options.COMMUNITY_ORIGIN ?? 'http://community:3000',
  };
  const keyFor = async (kid: string) => keys?.(kid);
  const access = createAccessTokenVerifier({
    keyFor,
    issuer: 'identity',
    audience: 'ltt',
  });
  const service = createServiceTokenVerifier(name, keyFor);

  async function call<T>(
    route: {
      method: 'GET' | 'POST';
      path: `/internal/${string}`;
      target: keyof typeof origins;
    },
    schema: JsonSchema<T>,
    input?: object,
    urlPath: string = route.path,
  ): Promise<T> {
    if (!internalRoutes.allows(route.target, route, name))
      throw new Error('Sai quyền tuyến nội bộ.');
    const response = await fetch(new URL(urlPath, origins[route.target]), {
      method: route.method,
      headers: {
        'x-service-token': sign(route.target),
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(settings.get('ops.serviceHttp.timeoutMs')),
      ...(input && { body: JSON.stringify(input) }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Dịch vụ nội bộ không sẵn sàng.');
    }
    return schema.parse(await response.json());
  }

  const revoked = new Map<string, number>();
  const tickets = createTickets(
    {
      save: async (key, value, ttl) =>
        (await redis.set(key, value, 'PX', ttl, 'NX')) === 'OK',
      take: (key) => redis.getdel(key),
    },
    async (sessionId) => {
      if (revoked.has(sessionId) || !enabled()) return true;
      const lookup = await call(
        revocation,
        identityRevocationStatus,
        undefined,
        revocation.path.replace(':sessionId', sessionId),
      );
      return lookup.revoked || revoked.has(sessionId);
    },
  );
  const offlineDelay = () =>
    settings.get('realtime.presence.offlineDelaySeconds') * second;
  const canShow = async (userId: string) => {
    if (!preferences) return false;
    const values = await preferences(userId);
    return (
      (values?.['privacy.showOnline'] ?? settings.get('privacy.showOnline')) ===
      true
    );
  };
  const limits = () => ({
    authMs: settings.get('realtime.session.authSeconds') * second,
    warnMs: settings.get('realtime.session.warnSeconds') * second,
    graceMs: settings.get('realtime.session.graceSeconds') * second,
    leaseMs: settings.get('realtime.presence.leaseSeconds') * second,
    heartbeatMs: settings.get('realtime.heartbeatSeconds') * second,
    frames: settings.get('realtime.maxFramesPerSecond'),
    frameBytes: settings.get('realtime.maxFrameKB') * kib,
    perSocketBytes: settings.get('realtime.sendQueueKB') * kib,
    totalBytes: settings.get('realtime.sendQueueTotalMB') * kib * kib,
    perIp: settings.get('realtime.session.unauthenticatedPerIp'),
    connections: settings.get('realtime.session.connections'),
    subscriptions: settings.get('realtime.presence.maxSubscriptions'),
    presenceAuthorizationMs:
      settings.get('realtime.presence.authorizationSeconds') * second,
    typingMs: settings.get('realtime.typing.ttlSeconds') * second,
    typingIntervalMs: settings.get('realtime.typing.intervalSeconds') * second,
  });
  const audience = (actorId: string, conversationId: string) =>
    call(realtimeTypingAudienceRoute, realtimeUsers, {
      actorId,
      conversationId,
    });
  const hub = new SessionHub(limits, {
    consume: tickets.consume,
    async online(principal, connectionId) {
      if (!enabled() || revoked.has(principal.sessionId))
        throw new Error('Phiên đã đóng.');
      subscribe(principal.userId);
      const key = leaseKey(principal.userId);
      const now = Date.now();
      const ttl = limits().leaseMs;
      const results = await redis
        .multi()
        .zremrangebyscore(key, '-inf', now - offlineDelay())
        .zadd(key, Math.min(now + ttl, principal.expiresAt), connectionId)
        .pexpire(key, ttl + offlineDelay())
        .exec();
      if (!results || results.some(([error]) => error))
        throw new Error('Không ghi được lease.');
    },
    offline(principal, connectionId) {
      void redis
        .zadd(leaseKey(principal.userId), 'XX', Date.now(), connectionId)
        .catch(failed);
    },
    async presence(actorId, users) {
      if (!(await canShow(actorId))) return [];
      const { userIds } = await call(realtimePresenceRoute, realtimeUsers, {
        actorId,
        userIds: users,
      });
      const visible = await Promise.all(
        userIds.map(async (id) => ((await canShow(id)) ? id : undefined)),
      );
      return visible.filter((id) => id !== undefined);
    },
    async watch(actor, id) {
      await audience(actor, id);
      return true;
    },
    async typing(actor, input) {
      const { userIds } = await audience(actor, input.conversationId);
      for (const userId of userIds)
        nc?.publish(subject(userId), JSON.stringify({ t: 'typing', d: input }));
    },
  });

  function subscribe(userId: string) {
    if (!nc || subscriptions.has(userId)) return;
    subscriptions.set(
      userId,
      nc.subscribe(subject(userId), {
        callback(error, message) {
          if (error || !enabled()) return;
          try {
            const parsed: unknown = message.json();
            const typing = realtimeTypingFrame.safeParse(parsed);
            if (typing.success) hub.typing(userId, typing.data.d);
            else hub.deliver(userId, parsed);
          } catch {
            failed();
          }
        },
      }),
    );
  }

  async function pollPresence() {
    const ids = [...hub.watchers()];
    if (!ids.length) return;
    const pipeline = redis.pipeline();
    const threshold = Date.now() - offlineDelay();
    for (const id of ids)
      pipeline.zcount(leaseKey(id), `(${threshold}`, '+inf');
    const results = await pipeline.exec();
    const states = new Map<string, boolean>();
    results?.forEach(([error, count], index) => {
      if (!error) states.set(ids[index]!, Number(count) > 0);
    });
    await hub.presence(states);
  }

  function track(worker: Promise<unknown>) {
    workers.push(
      worker.catch(() => {
        if (!signal.aborted) {
          healthy = false;
          hub.closeAll();
          failed();
        }
      }),
    );
  }

  return {
    routes(server) {
      const route = realtimeRoutes.ticket;
      server.post(
        route.path,
        { config: { permission: route.permission, logFailureContext: false } },
        async (request, reply) => {
          void reply.header('cache-control', 'no-store');
          function reject(code: 'p1.unavailable' | 'p1.invalid_session') {
            const problem = p1Failure(code);
            return reply
              .code(problem.status)
              .type('application/problem+json')
              .send(problem);
          }
          if (!enabled()) return reject('p1.unavailable');
          try {
            const token = request.headers['x-service-token'];
            if (
              typeof token !== 'string' ||
              (await service(token, route)) !== 'gateway'
            )
              return reject('p1.invalid_session');
            const bearer = request.headers.authorization;
            const principal = bearer?.startsWith('Bearer ')
              ? await access(bearer.slice('Bearer '.length))
              : undefined;
            if (principal && bearer) {
              const { exp } = JSON.parse(
                Buffer.from(bearer.split('.')[1] ?? '', 'base64url').toString(
                  'utf8',
                ),
              ) as { exp: number };
              if (Number.isSafeInteger(exp)) {
                const issued = await tickets.issue(
                  { ...principal, expiresAt: exp * second },
                  settings.get('realtime.session.ticketSeconds') * second,
                );
                if (issued) return issued;
              }
            }
            return reject('p1.invalid_session');
          } catch {
            return reject('p1.unavailable');
          }
        },
      );
    },
    async initialize() {
      await redis.connect();
      const connection = await open(true);
      nc = connection;
      keys = await openNatsServiceTokenKeys(connection);
      preferences = await openNatsUserPreferences(connection);
      await settings.start();
      const revocations = connection.subscribe(
        `evt.${identitySessionRevoked}`,
        {
          callback(error, message) {
            if (error) {
              healthy = false;
              hub.closeAll();
              return;
            }
            const parsed = identitySessionRevokedEvent.safeParse(
              message.json(),
            );
            if (parsed.success) {
              revoked.set(
                parsed.data.entity_id,
                Date.now() + settings.get('ops.serviceHttp.timeoutMs'),
              );
              hub.revoke(parsed.data.entity_id);
            }
          },
        },
      );
      await connection.flush();
      healthy = true;
      track(
        (async () => {
          for await (const status of connection.status()) {
            if (signal.aborted) break;
            if (status.type === 'disconnect') {
              healthy = false;
              hub.closeAll();
            }
            if (status.type === 'reconnect') {
              await connection.flush();
              healthy = true;
            }
          }
        })(),
      );
      signal.addEventListener('abort', () => revocations.unsubscribe(), {
        once: true,
      });
      const publish = createEventPublisher(
        connection,
        options.STARTUP_TIMEOUT_MS,
      );
      const consumer = {
        signal,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
      };
      track(
        runDurableConsumer(connection, {
          ...consumer,
          name: 'realtime-messaging',
          async handle(event) {
            if (!settings.get('release.realtime')) return;
            if (!enabled()) throw new Error('Realtime chưa sẵn sàng.');
            const { items } = await call(
              realtimeEventAudienceRoute,
              realtimeEventAudience,
              { eventId: event.event_id },
            );
            for (const { userId, update } of items)
              connection.publish(subject(userId), JSON.stringify(update));
            await connection.flush();
          },
        }),
      );
      track(
        runDurableConsumer(connection, {
          ...consumer,
          name: 'realtime-offline',
          async handle(event, eventSubject) {
            if (
              !settings.get('release.realtime') ||
              eventSubject !== `evt.${messagingSubjects.sent}` ||
              !event.occurred_at
            )
              return;
            if (!enabled()) throw new Error('Realtime chưa sẵn sàng.');
            const wait =
              Date.parse(event.occurred_at) +
              settings.get('realtime.push.offlineDelaySeconds') * second -
              Date.now();
            if (wait > 0) return wait;
            const { messageId, conversationId } = messagingEventPayload.parse(
              event.payload,
            );
            if (!messageId) return;
            const { userIds } = await call(
              messagingNotificationRecipients,
              messagingNotificationResult,
              undefined,
              `${messagingNotificationRecipients.path}?messageId=${messageId}`,
            );
            await Promise.all(
              userIds.map(async (recipientId) => {
                if (
                  await redis.zcount(
                    leaseKey(recipientId),
                    `(${Date.now()}`,
                    '+inf',
                  )
                )
                  return;
                await publish({
                  subject: realtimeOfflineSubject,
                  trace: {},
                  envelope: {
                    event_id: eventId(messageId, recipientId),
                    entity_id: messageId,
                    version: 1,
                    occurred_at: event.occurred_at,
                    payload: { recipientId, messageId, conversationId },
                  },
                });
              }),
            );
          },
        }),
      );
      track(
        (async () => {
          while (!signal.aborted) {
            if (enabled()) await hub.tick().catch(failed);
            else hub.closeAll();
            const active = new Set(hub.users());
            for (const [id, sub] of subscriptions)
              if (!active.has(id)) {
                sub.unsubscribe();
                subscriptions.delete(id);
              }
            for (const [id, expiry] of revoked)
              if (expiry <= Date.now()) revoked.delete(id);
            await delay(settings.get('realtime.session.tickMs'), undefined, {
              signal,
            });
          }
        })(),
      );
      track(
        (async () => {
          while (!signal.aborted) {
            if (enabled()) await pollPresence().catch(failed);
            await delay(
              settings.get('realtime.presence.batchSeconds') * second,
              undefined,
              { signal },
            );
          }
        })(),
      );
      ({ close: stopWs } = await openWebSocket({
        host: options.HTTP_HOST,
        port: options.WS_PORT,
        origin: options.PUBLIC_ORIGIN,
        maxPayload: limits().frameBytes,
        maxBackpressure: limits().perSocketBytes,
        hub,
        enabled,
      }));
    },
    async isReady() {
      return healthy && redis.status === 'ready';
    },
    async stop() {
      abort.abort();
      hub.closeAll();
      stopWs?.();
    },
    async close() {
      await nc?.close();
      await Promise.all(workers);
      await settings.stop();
      redis.disconnect();
    },
  };
}
