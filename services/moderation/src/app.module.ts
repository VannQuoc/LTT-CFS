import { exportCompletedSubject } from '@ltt/contracts';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import { setTimeout as delay } from 'node:timers/promises';
import {
  erasureCompletionSubjects,
  identityUserErased,
  moderationActivitySubject,
  moderationCaseClosed,
  moderationCaseOpened,
} from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createEventPublisher,
  createNatsConnector,
  decodeOutboxEvent,
  runDurableConsumer,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { registerModerationRoutes } from './modules/cases/http/routes.js';
import { PgCases } from './modules/cases/infrastructure/pg-cases.js';
import { PgReports } from './modules/cases/infrastructure/pg-reports.js';
import { createUpstream } from './modules/cases/infrastructure/upstream.js';
import type { env } from './env.js';
import {
  eraseReporter,
  moderationErasureConsumer,
} from './modules/cases/infrastructure/pg-erasure.js';

export const serviceName = 'moderation';
const subjects = new Set<string>([
  moderationActivitySubject,
  erasureCompletionSubjects.moderation,
  exportCompletedSubject('moderation'),
  moderationCaseOpened,
  moderationCaseClosed,
]);

export function createModerationService(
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
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  const auth = () =>
    createUpstream(
      options,
      (kid) => {
        if (!keyFor) throw new Error('Nguồn khoá chưa sẵn sàng.');
        return keyFor(kid);
      },
      () => settings.get('ops.serviceHttp.timeoutMs'),
    );
  let exportWorker: Promise<void> | undefined;
  const controller = new AbortController();
  const failed = () => logger.log('error', 'service.backgroundFailed');
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let consumer: Promise<void> | undefined;
  let outbox: Promise<void> | undefined;
  let stopped = false;
  let cleanup: Promise<void> | undefined;
  const workerFailed = () => {
    stopped = true;
    failed();
  };

  return {
    routes(server) {
      registerModerationRoutes(
        server,
        database,
        new PgReports(database),
        settings,
        auth(),
      );
    },
    async initialize() {
      await database.execute(
        sql`SELECT 1 FROM cases, reports, actions, appeals, audit_log, outbox, inbox LIMIT 0`,
      );
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      await settings.start();
      cleanup = (async () => {
        while (!controller.signal.aborted) {
          await PgCases.purge(database, {
            cases: settings.get('retention.closedCaseDays'),
            audit: settings.get('retention.auditDays'),
            batch: settings.get('moderation.retention.batchSize'),
          }).catch(failed);
          await delay(
            settings.get('moderation.retention.intervalHours') * 3_600_000,
            undefined,
            { signal: controller.signal },
          );
        }
      })().catch(() => {
        if (!controller.signal.aborted) workerFailed();
      });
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
          'moderation',
          exportProjection,
        ).catch(workerFailed);
      }
      consumer = runDurableConsumer(connection, {
        signal: controller.signal,
        name: moderationErasureConsumer,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
        handle: async (event, subject) => {
          if (subject === `evt.${identityUserErased}`)
            await eraseReporter(database, event);
        },
      }).catch(workerFailed);
      const publish = createEventPublisher(
        connection,
        options.STARTUP_TIMEOUT_MS,
      );
      outbox = runOutbox(database, {
        signal: controller.signal,
        batchSize: options.OUTBOX_BATCH_SIZE,
        pollMs: options.OUTBOX_POLL_MS,
        decode: decodeOutboxEvent,
        async send(event) {
          if (!subjects.has(event.subject))
            throw new Error('Chủ đề sự kiện Moderation không hợp lệ.');
          await publish(event);
        },
        failed,
      }).catch(workerFailed);
    },
    async isReady() {
      if (!connection || connection.isClosed() || !settings.ready || stopped)
        return false;
      await database.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await Promise.all([consumer, outbox, cleanup]);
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
