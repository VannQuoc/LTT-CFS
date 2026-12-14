import { exportCompletedSubject } from '@ltt/contracts';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import { setTimeout as delay } from 'node:timers/promises';
import {
  erasureCompletionSubjects,
  notificationEmailPreference,
  notificationGroupingKey,
  notificationQuietHours,
} from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  openNatsUserPreferences,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { NotificationTypeRegistry } from './domain/notification-types.js';
import { consumeActivity } from './infrastructure/activity.js';
import {
  activityConsumerName,
  PgActivity,
} from './infrastructure/pg-activity.js';
import { CaseOutcome } from './infrastructure/case-outcome.js';
import { OfflineMessage } from './infrastructure/offline-message.js';
import { consumeNotifications } from './infrastructure/consume.js';
import { registerNotificationRoutes } from './http/routes.js';
import {
  consumerName,
  PgNotifications,
} from './infrastructure/pg-notifications.js';
import { createUpstream } from './infrastructure/upstream.js';
import { createWebPush } from './infrastructure/web-push.js';
import { PgPush } from './infrastructure/pg-push.js';
import { quietUntil } from './application/push-policy.js';
import { emailPolicy } from './application/email-policy.js';
import { PgEmailQueue } from './infrastructure/pg-email.js';
import type { env } from './env.js';

export const serviceName = 'notification';

export function createNotificationService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: serviceName,
      appEnv: options.APP_ENV,
      warn: (event) => logger.log('warn', event),
    },
  );
  const store = new PgNotifications(database);
  const pushStore = new PgPush(database);
  const emailQueue = new PgEmailQueue(database);
  const legacyPushOrigins = new Set(
    options.PUSH_ORIGINS?.split(',').filter(Boolean),
  );
  const push =
    options.VAPID_PRIVATE_KEY &&
    options.APP_ENV !== 'staging' &&
    options.APP_ENV !== 'drill'
      ? createWebPush(
          options.VAPID_PRIVATE_KEY,
          () =>
            settings.get('notification.push.contact') ?? options.VAPID_CONTACT,
          () => {
            const configured = settings.get('notification.push.origins');
            return configured ? new Set(configured) : legacyPushOrigins;
          },
          () => settings.get('notification.push.sendTimeoutMs'),
          () => settings.get('notification.push.vapidTtlSeconds'),
        )
      : undefined;
  const upstream = createUpstream(options, () =>
    settings.get('ops.serviceHttp.timeoutMs'),
  );
  const activityStore = new PgActivity(database);
  const registry = new NotificationTypeRegistry([
    new CaseOutcome(),
    new OfflineMessage(),
  ]);
  let exportWorker: Promise<void> | undefined;
  const controller = new AbortController();
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let workers: Promise<void>[] = [];
  let stopped = false;
  const failed = () => logger.log('error', 'service.backgroundFailed');
  const workerFailed = () => {
    stopped = true;
    failed();
  };

  return {
    routes(server) {
      const findKey = async (kid: string) => keyFor?.(kid);
      registerNotificationRoutes(
        server,
        store,
        settings,
        pushStore,
        push,
        createServiceTokenVerifier(serviceName, findKey),
        createAccessTokenVerifier({
          keyFor: findKey,
          issuer: 'identity',
          audience: 'ltt',
        }),
      );
    },
    async initialize() {
      await database.execute(
        sql`SELECT 1 FROM notifications, activity_notifications, deleted_notification_posts, erased_recipients, push_subscriptions, push_dispatch, notification_email_queue, outbox, inbox LIMIT 0`,
      );
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      await settings.start();
      const preferences = await openNatsUserPreferences(connection);
      const publish = createEventPublisher(
        connection,
        options.STARTUP_TIMEOUT_MS,
      );
      if (options.EXPORT_STORE) {
        exportWorker = runExportParticipant(
          connection,
          {
            signal: controller.signal,
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
          },
          options.EXPORT_STORE,
          database,
          'notification',
          exportProjection,
        ).catch(workerFailed);
      }
      workers = [
        (async () => {
          while (!controller.signal.aborted) {
            try {
              const batch = await emailQueue.pending(
                settings.get('email.notification.batchSize'),
              );
              for (const { id } of batch) {
                if (controller.signal.aborted) break;
                await emailQueue.process(
                  id,
                  settings.get('email.notification.maxAgeHours'),
                  async (job) => {
                    if (settings.get('email.transport') !== 'resend') return;
                    try {
                      const prefs = await preferences(job.recipient);
                      const quiet = notificationQuietHours.safeParse(
                        prefs?.['notification.quietHours'],
                      );
                      const preference = notificationEmailPreference(job.type);
                      const policy = emailPolicy(
                        prefs?.[preference] ?? settings.get(preference),
                        new Date(),
                        (quiet.success && quiet.data) || {
                          start: settings.get(
                            'notification.push.quietStartHour',
                          ),
                          end: settings.get('notification.push.quietEndHour'),
                        },
                        settings.get('notification.quietUtcOffsetMinutes'),
                      );
                      if (policy.retryAt) return policy.retryAt;
                      if (
                        policy.enabled &&
                        (await upstream.eligible(job.recipient))
                      )
                        await upstream.deliverEmail(
                          job,
                          settings.get('email.notification.upstreamTimeoutMs'),
                        );
                    } catch {
                      failed();
                      return new Date(
                        Date.now() + settings.get('email.notification.retryMs'),
                      );
                    }
                  },
                );
              }
            } catch {
              failed();
            }
            await delay(settings.get('email.notification.pollMs'), undefined, {
              signal: controller.signal,
            });
          }
        })().catch(() => {
          if (!controller.signal.aborted) workerFailed();
        }),
        runDurableConsumer(connection, {
          signal: controller.signal,
          name: consumerName,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS,
          failed,
          handle: consumeNotifications(
            store,
            registry,
            upstream.loadReports,
            upstream.eligible,
            () => settings.get('notification.groupWindowMinutes'),
            Boolean(push),
          ),
        }).catch(workerFailed),
        runDurableConsumer(connection, {
          signal: controller.signal,
          name: activityConsumerName,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS,
          failed,
          handle: consumeActivity(activityStore, upstream, (type) => {
            const key = notificationGroupingKey(type);
            return key && settings.get(key)
              ? settings.get('notification.groupWindowMinutes')
              : 0;
          }),
        }).catch(workerFailed),
        runOutbox(database, {
          signal: controller.signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          failed,
          async send(event) {
            if (
              event.subject !== erasureCompletionSubjects.notification &&
              event.subject !== exportCompletedSubject('notification')
            )
              throw new Error('Chủ đề outbox Notification không hợp lệ.');
            await publish(event);
          },
        }).catch(workerFailed),
        (async () => {
          while (!controller.signal.aborted) {
            const days = settings.get('retention.notificationDays');
            const batch = settings.get('notification.retention.batchSize');
            await Promise.all([
              pushStore
                .purge(
                  days,
                  batch,
                  settings.get('notification.push.rateWindowSeconds'),
                )
                .catch(failed),
              activityStore.purge(days, batch).catch(failed),
            ]);
            await delay(
              settings.get('notification.retention.pollMinutes') * 60_000,
              undefined,
              { signal: controller.signal },
            );
          }
        })().catch(() => {
          if (!controller.signal.aborted) workerFailed();
        }),
      ];
      if (push && preferences)
        workers.push(
          (async () => {
            while (!controller.signal.aborted) {
              try {
                const batch = await pushStore.pending(
                  settings.get('notification.push.batchSize'),
                );
                for (const { recipient, id, type } of batch) {
                  if (controller.signal.aborted) break;
                  const ttlSeconds = settings.get(
                    'notification.push.ttlSeconds',
                  );
                  const preference = registry.byType(type)?.pushPreference;
                  const outbound =
                    preference && settings.get('ops.outboundPush');
                  const prefs = outbound
                    ? await preferences(recipient)
                    : undefined;
                  const quiet = notificationQuietHours.safeParse(
                    prefs?.['notification.quietHours'],
                  );
                  const allowed = quiet.success ? quiet.data : null;
                  const enabled =
                    preference !== undefined &&
                    prefs?.[preference] === true &&
                    !quietUntil(
                      new Date(),
                      allowed?.start ??
                        settings.get('notification.push.quietStartHour'),
                      allowed?.end ??
                        settings.get('notification.push.quietEndHour'),
                      settings.get('notification.quietUtcOffsetMinutes'),
                    ) &&
                    (await upstream.eligible(recipient));
                  await pushStore.dispatch(
                    recipient,
                    id,
                    {
                      enabled,
                      ttlSeconds,
                      maxPerHour: settings.get('notification.push.maxPerHour'),
                      windowSeconds: settings.get(
                        'notification.push.rateWindowSeconds',
                      ),
                    },
                    (endpoint) => push.deliver(endpoint, ttlSeconds),
                    failed,
                  );
                }
              } catch {
                failed();
              }
              await delay(settings.get('notification.push.pollMs'), undefined, {
                signal: controller.signal,
              });
            }
          })().catch(() => {
            if (!controller.signal.aborted) workerFailed();
          }),
        );
    },
    async isReady() {
      if (!connection || connection.isClosed() || !settings.ready || stopped)
        return false;
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all(workers);
      await exportWorker;
      settings.stop();
    },
    async close() {
      try {
        await connection?.close();
      } finally {
        await database.close();
      }
    },
  };
}
