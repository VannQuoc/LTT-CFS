import { Kvm } from '@nats-io/kv';
import type { KV } from '@nats-io/kv';
import type { NatsConnection } from '@nats-io/transport-node';
import { jetstream } from '@nats-io/jetstream';
import { settingsChanged, settingsChangedPayload } from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  checkDependencies,
  createDependencies,
  decodeOutboxEvent,
  publishEvent,
  settingsKvKey,
  waitBetweenRuns,
  writeVersionedKv,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import type { env } from './env.js';
import { ChangeSetting } from './modules/settings/application/change-setting.js';
import {
  buckets,
  markSynced,
  PgSettingsStore,
  settingsRows,
} from './modules/settings/infrastructure/pg-settings.js';
import { registerSettingsRoutes } from './modules/settings/http/routes.js';

const layers = { cfg: 'config', feat: 'feature' } as const;

export function createSettingsService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const store = new PgSettingsStore(database);
  const useCase = new ChangeSetting(
    store,
    async (actor, permission) =>
      actor.id === options.OPERATOR_ID && permission === 'PLATFORM_ADMIN',
    new Set(),
  );
  const dependencies = createDependencies(options);
  const controller = new AbortController();
  const { signal } = controller;
  const workers: Promise<void>[] = [];
  let nats: NatsConnection | undefined;
  const failed = () => logger.log('error', 'service.backgroundFailed');
  let workerStopped = false;
  const track = (worker: Promise<void>) =>
    workers.push(
      worker.catch(() => {
        workerStopped = true;
        failed();
      }),
    );

  return {
    routes(server) {
      registerSettingsRoutes(server, useCase, {
        id: options.OPERATOR_ID,
        token: options.OPERATOR_TOKEN,
      });
    },
    async initialize() {
      await database.execute(sql`SELECT 1`);
      await dependencies.redis.connect();
      nats = await dependencies.nats(true);
      const js = jetstream(nats, { timeout: options.STARTUP_TIMEOUT_MS });
      const manager = new Kvm(js);
      const kv: Record<keyof typeof layers, KV> = {
        cfg: await manager.open('cfg'),
        feat: await manager.open('feat'),
      };
      await Promise.all(Object.values(kv).map((bucket) => bucket.status()));

      const reconcile = async () => {
        for (const layer of ['config', 'feature'] as const) {
          for await (const row of settingsRows(
            database,
            layer,
            options.OUTBOX_BATCH_SIZE,
          )) {
            if (signal.aborted) return;
            await writeVersionedKv(
              kv[buckets[layer]],
              settingsKvKey(row),
              row,
              signal,
            );
            await markSynced(database, layer, row);
          }
        }
      };
      await reconcile();

      track(
        runOutbox(database, {
          signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          async send(event) {
            if (event.subject !== settingsChanged)
              throw new Error('Sự kiện không thuộc settings.');
            // Consumers may read settings as soon as they receive the event.
            const { bucket, row } = settingsChangedPayload.parse(
              event.envelope.payload,
            );
            await writeVersionedKv(kv[bucket], settingsKvKey(row), row, signal);
            await publishEvent(js, event);
          },
          async afterPublish(tx, event) {
            const { bucket, row } = settingsChangedPayload.parse(
              event.envelope.payload,
            );
            await markSynced(tx, layers[bucket], row);
          },
          failed,
        }),
      );
      track(
        (async () => {
          while (!signal.aborted) {
            await waitBetweenRuns(options.SETTINGS_RECONCILE_MS, signal);
            if (signal.aborted) break;
            try {
              await reconcile();
            } catch {
              failed();
            }
          }
        })(),
      );
    },
    async isReady() {
      if (!nats || workerStopped) return false;
      await database.execute(sql`SELECT 1`);
      return checkDependencies(
        nats,
        dependencies.redis,
        options.STARTUP_TIMEOUT_MS,
      );
    },
    async stop() {
      controller.abort();
      await Promise.all(workers);
    },
    async close() {
      dependencies.redis.disconnect();
      try {
        await nats?.close();
      } finally {
        await database.close();
      }
    },
  };
}
