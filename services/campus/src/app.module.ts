import { setTimeout as delay } from 'node:timers/promises';
import {
  campusContributionSubjects,
  campusMediaPublished,
  campusMediaRemoved,
  erasureCompletionSubjects,
  exportCompletedSubject,
  identityUserErased,
  moderationCaseClosed,
  timetableSubject,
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
  runExportParticipant,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { env } from './env.js';
import { registerCampusRoutes } from './http/routes.js';
import { basemapTick } from './infrastructure/basemap-build.js';
import { basemaps } from './infrastructure/basemaps.js';
import { closeHold, registerEvidence } from './infrastructure/evidence.js';
import { maintain } from './infrastructure/maintenance.js';
import { crawlSchoolNews } from './infrastructure/school-news.js';
import {
  campusConsumer,
  eraseUser,
  exportProjection,
} from './infrastructure/private-data.js';
import { createUpstream } from './infrastructure/upstream.js';

export const serviceName = 'campus';
const subjects = new Set<string>([
  ...Object.values(campusContributionSubjects),
  campusMediaPublished,
  campusMediaRemoved,
  timetableSubject,
  erasureCompletionSubjects.campus,
  exportCompletedSubject(serviceName),
]);

export function createCampusService(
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
      warn: (event) => logger.log('warn', event),
    },
  );
  const controller = new AbortController();
  const workers: Promise<void>[] = [];
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let stopped = false;
  let upstream: ReturnType<typeof createUpstream> | undefined;
  const failed = () => logger.log('error', 'service.backgroundFailed');
  function start(work: Promise<void>) {
    workers.push(
      work.catch(() => {
        if (!controller.signal.aborted) {
          stopped = true;
          failed();
        }
      }),
    );
  }
  return {
    routes(server) {
      const auth = createUpstream(
        options,
        (kid) => {
          if (!keyFor) throw new Error('Nguồn khoá chưa sẵn sàng.');
          return keyFor(kid);
        },
        () => settings.get('ops.serviceHttp.timeoutMs'),
        () => settings.get('campus.review.nameBatchSize'),
      );
      upstream = auth;
      registerCampusRoutes(server, db, settings, auth);
      registerEvidence(server, db, auth);
    },
    async initialize() {
      await db.execute(
        sql`SELECT 1 FROM teachers, places, basemap_builds, outbox, inbox LIMIT 0`,
      );
      connection = await open(true);
      keyFor = await openNatsServiceTokenKeys(connection);
      await settings.start();
      start(crawlSchoolNews(db, settings, controller.signal, failed));
      const consumer = {
        signal: controller.signal,
        timeout: options.STARTUP_TIMEOUT_MS,
        maxDeliver: options.CONSUMER_MAX_DELIVER,
        retryMs: options.CONSUMER_RETRY_MS,
        failed,
      };
      start(
        runDurableConsumer(connection, {
          ...consumer,
          name: campusConsumer,
          async handle(event, subject) {
            if (subject === `evt.${identityUserErased}`)
              await eraseUser(db, event);
            if (subject === `evt.${moderationCaseClosed}`)
              await closeHold(db, event);
          },
        }),
      );
      if (options.EXPORT_STORE)
        start(
          runExportParticipant(
            connection,
            { ...consumer, maxDeliver: Infinity },
            options.EXPORT_STORE,
            db,
            serviceName,
            exportProjection,
          ),
        );
      const publish = createEventPublisher(
        connection,
        options.STARTUP_TIMEOUT_MS,
      );
      start(
        runOutbox(db, {
          signal: controller.signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          failed,
          async send(event) {
            if (!subjects.has(event.subject))
              throw new Error('Chủ đề sự kiện Campus không hợp lệ.');
            await publish(event);
          },
        }),
      );
      const store = basemaps(db);
      start(
        (async () => {
          while (!controller.signal.aborted) {
            const config = settings.get('campus.map.build');
            const busy = upstream
              ? await basemapTick(store, config, {
                  fetch,
                  now: () => new Date(),
                  uploads: upstream.basemapUploads,
                  purge: upstream.basemapDelete,
                  warn: () => logger.log('warn', 'service.backgroundFailed'),
                }).catch(() => {
                  failed();
                  return false;
                })
              : false;
            if (!busy)
              await delay(config.pollSeconds * 1000, undefined, {
                signal: controller.signal,
              });
          }
        })(),
      );
      start(
        (async () => {
          while (!controller.signal.aborted) {
            await maintain(
              db,
              settings.get('campus.jobs.batchSize'),
              settings.get('retention.moderatedContentDays'),
              settings.get('retention.withdrawnContentDays'),
            ).catch(failed);
            await delay(
              settings.get('campus.jobs.intervalSeconds') * 1000,
              undefined,
              { signal: controller.signal },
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
      await Promise.all(workers);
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
