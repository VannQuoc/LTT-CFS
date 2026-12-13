import { exportCompletedSubject } from '@ltt/contracts';
import { runExportParticipant } from '@ltt/service-kit';
import { exportProjection } from './export-projection.js';
import { Kvm } from '@nats-io/kv';
import type { KV } from '@nats-io/kv';
import type { NatsConnection } from '@nats-io/transport-node';
import { jetstream } from '@nats-io/jetstream';
import {
  erasureCompletionSubjects,
  serviceStatusEntry,
  settingsChanged,
  settingsChangedPayload,
} from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import {
  checkDependencies,
  createDependencies,
  decodeOutboxEvent,
  openNatsServiceTokenKeys,
  runDurableConsumer,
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
import {
  registerEmailUnsubscribe,
  registerSettingsRoutes,
} from './modules/settings/http/routes.js';
import { createSettingsAuthorization } from './modules/settings/infrastructure/authorization.js';
import {
  erasureConsumer,
  PgPreferences,
} from './modules/settings/infrastructure/pg-preferences.js';

const layers = { cfg: 'config', feat: 'feature' } as const;

export function createSettingsService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const store = new PgSettingsStore(database);
  const useCase = new ChangeSetting(store, new Set());
  const prefs = new PgPreferences(database);
  let keyFor: Awaited<ReturnType<typeof openNatsServiceTokenKeys>> | undefined;
  let svcstat: KV | undefined;
  let syncUser:
    ((userId: string, tx?: DbSession) => Promise<boolean>) | undefined;
  const auth = createSettingsAuthorization(
    options,
    async (kid) => {
      if (!keyFor) throw new Error('Nguồn JWKS chưa sẵn sàng.');
      return keyFor(kid);
    },
    () => store.operationalNumber('ops.serviceHttp.timeoutMs'),
  );
  const dependencies = createDependencies(options);
  let exportWorker: Promise<void> | undefined;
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
      const syncPreferences = (userId: string) => {
        if (!syncUser) throw new Error('Chưa kết nối uprefs.');
        return syncUser(userId);
      };
      registerEmailUnsubscribe(server, auth, prefs, syncPreferences);
      registerSettingsRoutes(server, {
        auth,
        store,
        prefs,
        useCase,
        environment: options.APP_ENV,
        operatorToken: options.OPERATOR_TOKEN,
        syncPreferences,
        async status() {
          if (!svcstat) throw new Error('Chưa kết nối svcstat.');
          const instances = [];
          for await (const key of await svcstat.keys('svcstat.>')) {
            const entry = await svcstat.get(key);
            if (entry?.operation !== 'PUT') continue;
            try {
              const status = serviceStatusEntry.safeParse(entry.json());
              if (
                status.success &&
                key === `svcstat.${status.data.service}.${status.data.instance}`
              )
                instances.push(status.data);
            } catch {
              failed();
            }
          }
          return instances.sort(
            (a, b) =>
              a.service.localeCompare(b.service) ||
              a.instance.localeCompare(b.instance),
          );
        },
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
      const uprefs = await manager.open('uprefs');
      svcstat = await manager.open('svcstat');
      keyFor = await openNatsServiceTokenKeys(nats);
      await Promise.all(
        [...Object.values(kv), uprefs, svcstat].map((bucket) =>
          bucket.status(),
        ),
      );
      const synchronize = (userId: string, tx?: DbSession) =>
        prefs.sync(
          userId,
          (row) => writeVersionedKv(uprefs, userId, row, signal),
          tx,
        );
      syncUser = synchronize;

      const reconcile = async () => {
        const batch = await store.operationalNumber(
          'ops.settings.reconcileBatchSize',
        );
        for (const layer of ['config', 'feature'] as const) {
          for await (const row of settingsRows(database, layer, batch)) {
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
        for await (const userId of prefs.users(batch)) {
          if (signal.aborted) return;
          await synchronize(userId);
        }
      };
      if (options.EXPORT_STORE) {
        exportWorker = runExportParticipant(
          nats,
          {
            signal: signal,
            timeout: options.STARTUP_TIMEOUT_MS,
            maxDeliver: Infinity,
            retryMs: options.CONSUMER_RETRY_MS,
            failed,
          },
          options.EXPORT_STORE,
          database,
          'settings',
          exportProjection,
        ).catch(failed);
      }
      await reconcile();
      track(
        runDurableConsumer(nats, {
          signal,
          name: erasureConsumer,
          timeout: options.STARTUP_TIMEOUT_MS,
          maxDeliver: options.CONSUMER_MAX_DELIVER,
          retryMs: options.CONSUMER_RETRY_MS,
          failed,
          handle: (event) =>
            prefs.erase(event, (userId) => uprefs.purge(userId)),
        }),
      );

      track(
        runOutbox(database, {
          signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          async send(event, tx) {
            if (
              event.subject === erasureCompletionSubjects.settings ||
              event.subject === exportCompletedSubject('settings')
            )
              return publishEvent(js, event);
            if (event.subject !== settingsChanged)
              throw new Error('Sự kiện không thuộc settings.');
            const change = settingsChangedPayload.parse(event.envelope.payload);
            if (change.bucket === 'uprefs') {
              if (!(await synchronize(change.userId, tx))) return;
            } else {
              await writeVersionedKv(
                kv[change.bucket],
                settingsKvKey(change.row),
                change.row,
                signal,
              );
            }
            await publishEvent(js, event);
          },
          async afterPublish(tx, event) {
            if (event.subject !== settingsChanged) return;
            const change = settingsChangedPayload.parse(event.envelope.payload);
            if (change.bucket !== 'uprefs')
              await markSynced(tx, layers[change.bucket], change.row);
          },
          failed,
        }),
      );
      track(
        (async () => {
          let interval = options.SETTINGS_RECONCILE_MS;
          while (!signal.aborted) {
            try {
              interval = await store.operationalNumber(
                'ops.settings.reconcileMs',
              );
            } catch {
              failed();
            }
            await waitBetweenRuns(interval, signal);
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
      await exportWorker;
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
