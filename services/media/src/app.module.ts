import { exportCompletedSubject } from '@ltt/contracts';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import { erasureCompletionSubjects } from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { ObjectStore } from '@ltt/object-store';
import {
  createAccessTokenVerifier,
  createEventPublisher,
  createNatsConnector,
  createServiceTokenVerifier,
  decodeOutboxEvent,
  NatsSettingsTransport,
  openNatsServiceTokenKeys,
  runDurableConsumer,
  SettingsClient,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { consumeMedia } from './infrastructure/events.js';
import type { env } from './env.js';
import { registerMediaRoutes } from './http/routes.js';
import { basemapStorage } from './infrastructure/basemap.js';
import { cloudflare } from './infrastructure/cdn.js';
import { consumerName, PgMedia } from './infrastructure/pg-media.js';
import { storyVideoPolicy } from './infrastructure/story-video-policy.js';

export function createMediaService(
  options: ReturnType<typeof env.read>,
  db: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const open = createNatsConnector(options);
  const settings = new SettingsClient(
    new NatsSettingsTransport(() => open(false), options.STARTUP_TIMEOUT_MS),
    {
      reader: 'media',
      appEnv: options.APP_ENV,
      warn: (event) => logger.log('warn', event),
    },
  );
  const buckets = {
    private: options.MEDIA_PRIVATE_BUCKET,
    public: options.MEDIA_PUBLIC_BUCKET,
  };
  const createStore = (bucket: string) =>
    new ObjectStore({
      endpoint: options.R2_ENDPOINT,
      region: 'auto',
      bucket,
      accessKeyId: options.R2_ACCESS_KEY_ID,
      secretAccessKey: options.R2_SECRET_ACCESS_KEY,
    });
  const stores = {
    private: createStore(buckets.private),
    public: createStore(buckets.public),
  };
  const media = new PgMedia(
    db,
    stores,
    buckets,
    options.MEDIA_PUBLIC_ORIGIN,
    cloudflare(options.CLOUDFLARE_MEDIA_ZONE, options.CLOUDFLARE_MEDIA_TOKEN),
    {
      uploadSeconds: () => settings.get('media.upload.ticketSeconds'),
      imageTypes: () => settings.get('media.upload.imageTypes'),
      maxBytes: () => settings.get('media.upload.maxImageMB') * 1024 * 1024,
      signedSeconds: () => settings.get('media.signedUrlMinutes') * 60,
      assetBatchLimit: () => settings.get('media.api.assetBatchLimit'),
      viewOnceSeconds: () => settings.get('media.viewOnce.signedSeconds'),
      storyTypeBatch: () => settings.get('content.story.maxPerAuthor'),
      orphanHours: () => settings.get('media.upload.orphanHours'),
      sweepBatchSize: () => settings.get('media.worker.sweepBatchSize'),
      expiredGraceMinutes: () =>
        settings.get('media.worker.expiredGraceMinutes'),
      moderatedDays: () => settings.get('retention.moderatedContentDays'),
      timeoutSeconds: () => settings.get('media.worker.imageTimeoutSeconds'),
      pixels: () => settings.get('media.worker.maxImageMegapixels') * 1_000_000,
      edge: () => settings.get('media.upload.maxImageEdgePx'),
      blurhash: () => settings.get('media.worker.blurhash'),
      webp: () => settings.get('media.worker.webp'),
      native: () => settings.get('media.worker.native'),
      retryMs: () => settings.get('media.worker.retryMs'),
      scannerEnabled: () => settings.get('safety.scanner.enabled'),
      videoOptionsCacheSeconds: () =>
        settings.get('media.upload.storyVideoOptionsCacheSeconds'),
      video: (school) => storyVideoPolicy(settings, school),
    },
  );
  let exportWorker: Promise<void> | undefined;
  const controller = new AbortController();
  let connection: Awaited<ReturnType<typeof open>> | undefined;
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let background: Promise<void> | undefined;
  let stopped = false;
  const failed = () => logger.log('error', 'service.backgroundFailed');
  const exited = () => {
    if (controller.signal.aborted) return;
    stopped = true;
    failed();
  };
  return {
    routes(server) {
      if (options.MEDIA_ROLE === 'worker') return;
      const lookup = async (kid: string) => keyFor?.(kid);
      registerMediaRoutes(
        server,
        media,
        createServiceTokenVerifier('media', lookup),
        createAccessTokenVerifier({
          keyFor: lookup,
          issuer: 'identity',
          audience: 'ltt',
        }),
        (school) =>
          settings.get('campus.timetable.maxFileMB', { school }) * 1024 * 1024,
        (school) =>
          settings.get('campus.timetable.downloadSeconds', { school }),
        basemapStorage(stores.public, options.MEDIA_PUBLIC_ORIGIN, {
          uploadSeconds: () => settings.get('media.upload.ticketSeconds'),
          maxFileBytes: () =>
            settings.get('media.basemap.maxFileMB') * 1024 * 1024,
        }),
      );
    },
    async initialize() {
      await db.execute(
        sql`SELECT 1 FROM media_assets, media_jobs, outbox, inbox LIMIT 0`,
      );
      await settings.start();
      if (options.MEDIA_ROLE === 'worker') {
        const { runMediaWorker } = await import('./infrastructure/worker.js');
        background = runMediaWorker(
          media,
          controller.signal,
          failed,
          () => settings.get('media.worker.pollMs'),
          () => settings.get('media.worker.sweepSeconds') * 1000,
        ).catch(exited);
        return;
      }
      const nats = await open(true);
      connection = nats;
      keyFor = await openNatsServiceTokenKeys(nats);
      const publish = createEventPublisher(nats, options.STARTUP_TIMEOUT_MS);
      if (options.EXPORT_STORE) {
        exportWorker = runExportParticipant(
          nats,
          {
            signal: controller.signal,
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
          },
          options.EXPORT_STORE,
          db,
          'media',
          exportProjection,
        ).catch(exited);
      }
      background = Promise.all([
        runDurableConsumer(nats, {
          name: consumerName,
          signal: controller.signal,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS ?? options.OUTBOX_POLL_MS,
          failed,
          handle: consumeMedia(media),
        }).catch(exited),
        runOutbox(db, {
          signal: controller.signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          failed,
          async send(event) {
            if (
              event.subject !== erasureCompletionSubjects.media &&
              event.subject !== exportCompletedSubject('media')
            )
              throw new Error('Chủ đề Media không hợp lệ.');
            await publish(event);
          },
        }).catch(exited),
      ]).then(() => undefined);
    },
    async isReady() {
      if (
        stopped ||
        !settings.ready ||
        (options.MEDIA_ROLE === 'api' && (!connection || connection.isClosed()))
      )
        return false;
      await db.execute(sql`SELECT 1`);
      return true;
    },
    async stop() {
      controller.abort();
      await background;
      await exportWorker;
      settings.stop();
    },
    async close() {
      try {
        await connection?.close();
      } finally {
        stores.private.close();
        stores.public.close();
        await db.close();
      }
    },
  };
}
