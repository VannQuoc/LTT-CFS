import { setTimeout as delay } from 'node:timers/promises';
import {
  identityUserErased,
  internalRoutes,
  mediaAccepted,
  mediaMessageImageResult,
  mediaServiceRoutes,
  messagingPeersResult,
  messagingPeersRoute,
  settingsRegistry,
} from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  captureTrace,
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  openNatsUserPreferences,
  runDurableConsumer,
  runExportParticipant,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { z } from 'zod';
import { ReceiptBuffer } from './application/receipt-buffer.js';
import { registerMessagingRoutes } from './http/routes.js';
import { registerMessagingEvidence } from './infrastructure/evidence.js';
import {
  moderationCaseClosed,
  moderationCaseClosedPayload,
} from '@ltt/contracts';
import {
  eraseMessagingUser,
  messagingErasureConsumer,
  messagingExport,
} from './infrastructure/privacy.js';
import { MessagingFailure, MessagingStore } from './infrastructure/store.js';
import type { env } from './env.js';

export const serviceName = 'messaging';
const millisecondsPerMinute = 60_000;

export function createMessagingService(
  options: ReturnType<typeof env.read>,
  db: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: serviceName,
      appEnv: options.APP_ENV,
      warn: (code) => logger.log('warn', code),
    },
  );
  const sign = createServiceTokenSigner(
    serviceName,
    options.SERVICE_SIGNING_KEY,
  );
  const controller = new AbortController();
  const signal = controller.signal;
  const tasks: Promise<unknown>[] = [];
  const receiptBuffer = new ReceiptBuffer();
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let preferences:
    Awaited<ReturnType<typeof openNatsUserPreferences>> | undefined;
  let stopped = false;
  const failed = () => logger.log('error', 'service.backgroundFailed');
  function track(task: Promise<unknown>) {
    tasks.push(
      task.catch(() => {
        if (signal.aborted) return;
        stopped = true;
        failed();
      }),
    );
  }
  const origins = {
    community: options.COMMUNITY_ORIGIN ?? 'http://community:3000',
    media: options.MEDIA_ORIGIN ?? 'http://media:3000',
  };
  const signingKey = async (kid: string) => keyFor?.(kid);

  function store(requestId: string) {
    async function call<T>(
      route:
        | typeof messagingPeersRoute
        | typeof mediaServiceRoutes.reserveMessage
        | typeof mediaServiceRoutes.messageImage,
      schema: z.ZodType<T>,
      body: object,
    ): Promise<T> {
      if (!internalRoutes.allows(route.target, route, serviceName))
        throw new MessagingFailure('p1.unavailable');
      const trace = captureTrace(requestId);
      const result = await fetch(new URL(route.path, origins[route.target]), {
        method: route.method,
        headers: {
          'x-service-token': sign(route.target),
          'x-request-id': requestId,
          'content-type': 'application/json',
          ...(trace.traceparent && { traceparent: trace.traceparent }),
          ...(trace.tracestate && { tracestate: trace.tracestate }),
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(settings.get('ops.serviceHttp.timeoutMs')),
      });
      if (!result.ok) {
        await result.body?.cancel();
        throw new MessagingFailure('p1.unavailable');
      }
      return schema.parse(await result.json());
    }
    return new MessagingStore(
      db,
      () => ({
        ...settings.get('messaging.conversation.limits'),
        maxLength: settings.get('messaging.message.maxLength'),
        recallMinutes: settings.get('messaging.message.recallMinutes'),
        receiptMs: settings.get('messaging.receipt.flush').coalesceMs,
        receiptCapacity: settings.get('messaging.receipt.flush').capacity,
        once: {
          enabled: settings.get('release.viewOnce'),
          days: settings.get('messaging.viewOnce.unopenedDays'),
          reportHours: settings.get('messaging.viewOnce.reportHours'),
          retrySeconds: settings.get('messaging.viewOnce.retrySeconds'),
          graceMinutes: settings.get('messaging.viewOnce.expiryGraceMinutes'),
        },
      }),
      async (actorId, userIds) =>
        (
          await call(messagingPeersRoute, messagingPeersResult, {
            actorId,
            userIds,
          })
        ).peers,
      async (id) => {
        const policy = settingsRegistry['privacy.dmFrom'];
        try {
          if (!preferences) return false;
          const value = (await preferences(id))?.['privacy.dmFrom'];
          return value === undefined
            ? policy.default === 'everyone'
            : policy.schema.safeParse(value).data === 'everyone';
        } catch {
          return false;
        }
      },
      async (ownerId, targetId, mediaId, expiresAt) =>
        (
          await call(mediaServiceRoutes.reserveMessage, mediaAccepted, {
            ownerId,
            targetId,
            assets: [mediaId],
            ...(expiresAt && { expiresAt, purpose: 'view_once' }),
          })
        ).accepted,
      async (targetId, mediaId, viewOnceUntil) =>
        (
          await call(mediaServiceRoutes.messageImage, mediaMessageImageResult, {
            targetId,
            mediaId,
            ...(viewOnceUntil && { viewOnceUntil }),
          })
        ).url ?? undefined,
      receiptBuffer,
      {
        async resolve(actorId, accountIds) {
          const { peers } = await call(
            messagingPeersRoute,
            messagingPeersResult,
            { actorId, accountIds },
          );
          return peers
            .filter((peer) => peer.accountId && peer.eligible && !peer.blocked)
            .map(({ userId }) => userId);
        },
        async roster(actorId, userIds) {
          const { peers } = await call(
            messagingPeersRoute,
            messagingPeersResult,
            {
              actorId,
              userIds,
              conversationRoster: true,
            },
          );
          return peers.filter((peer) => peer.eligible && !peer.blocked);
        },
      },
    );
  }

  const maintenance = store(globalThis.crypto.randomUUID());
  return {
    routes(server) {
      const verifyService = createServiceTokenVerifier(serviceName, signingKey);
      registerMessagingEvidence(server, db, verifyService, {
        origin: origins.media,
        key: options.SERVICE_SIGNING_KEY,
        timeout: () => settings.get('ops.serviceHttp.timeoutMs'),
      });
      registerMessagingRoutes(
        server,
        store,
        verifyService,
        createAccessTokenVerifier({
          keyFor: signingKey,
          issuer: 'identity',
          audience: 'ltt',
        }),
        () => settings.get('release.messaging'),
        () => settings.get('messaging.conversation.limits').pageSize,
        db,
        () => settings.get('realtime.sync.pageSize'),
      );
    },
    async initialize() {
      await db.execute(
        sql`SELECT 1 FROM conversations, conversation_members, messages, inbox, outbox, messaging_pts, messaging_user_events LIMIT 0`,
      );
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      preferences = await openNatsUserPreferences(connection);
      await settings.start();
      const publish = createEventPublisher(
        connection,
        options.STARTUP_TIMEOUT_MS,
      );
      track(
        runOutbox(db, {
          signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          send: publish,
          failed,
        }),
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
          name: messagingErasureConsumer,
          handle: async (event, subject) => {
            if (subject === `evt.${identityUserErased}`)
              await eraseMessagingUser(db, event);
          },
        }),
      );
      track(
        runDurableConsumer(connection, {
          ...consumer,
          name: 'messaging-moderation',
          handle: async (event, subject) => {
            if (subject === `evt.${moderationCaseClosed}`) {
              const closed = moderationCaseClosedPayload.parse(event.payload);
              if (closed.targetType === 'message')
                await db.execute(
                  sql`DELETE FROM message_evidence_holds WHERE case_id = ${closed.caseId}`,
                );
            }
          },
        }),
      );
      if (options.EXPORT_STORE)
        track(
          runExportParticipant(
            connection,
            { ...consumer, maxDeliver: Infinity },
            options.EXPORT_STORE,
            db,
            serviceName,
            messagingExport,
          ),
        );
      track(
        (async () => {
          while (!signal.aborted) {
            const { batchSize, pollMs } = settings.get(
              'messaging.receipt.flush',
            );
            await maintenance.flushReceipts(batchSize).catch(failed);
            await delay(pollMs, undefined, { signal });
          }
        })(),
      );
      track(
        (async () => {
          while (!signal.aborted) {
            await db
              .execute(
                sql`
              DELETE FROM messaging_user_events WHERE (user_id, pts) IN (
                SELECT user_id, pts FROM messaging_user_events
                WHERE created_at < clock_timestamp() - make_interval(days => ${settings.get('retention.userEventDays')})
                ORDER BY created_at LIMIT ${settings.get('messaging.receipt.flush').batchSize}
              )
            `,
              )
              .catch(failed);
            await maintenance
              .purgeRecall(
                settings.get('retention.withdrawnContentDays'),
                settings.get('messaging.receipt.flush').batchSize,
              )
              .catch(failed);
            await delay(
              settings.get('messaging.retention.pollMinutes') *
                millisecondsPerMinute,
              undefined,
              { signal },
            );
          }
        })(),
      );
      track(
        (async () => {
          while (!signal.aborted) {
            await maintenance
              .purgeOnce(settings.get('messaging.receipt.flush').batchSize)
              .catch(failed);
            await delay(
              settings.get('messaging.viewOnce.pollSeconds') * 1_000,
              undefined,
              { signal },
            );
          }
        })(),
      );
    },
    async isReady() {
      if (!connection || connection.isClosed() || !settings.ready || stopped)
        return false;
      await db.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all(tasks);
      await maintenance
        .flushReceipts(settings.get('messaging.receipt.flush').batchSize, true)
        .catch(failed);
      settings.stop();
    },
    async close() {
      try {
        await connection?.close();
      } finally {
        await db.close();
      }
    },
  };
}
