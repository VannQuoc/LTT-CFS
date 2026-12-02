import { recordChangedEvent } from '@ltt/contracts';
import { runOutbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  checkDependencies,
  createDependencies,
  decodeOutboxEvent,
  NatsSettingsTransport,
  publishEvent,
  runConsumer,
  SettingsClient,
  waitBetweenRuns,
} from '@ltt/service-kit';
import type { createLogger, ServiceDefinition } from '@ltt/service-kit';
import { jetstream } from '@nats-io/jetstream';
import type { NatsConnection } from '@nats-io/transport-node';
import type { env } from './env.js';
import { SaveRecord } from './modules/records/application/save-record.js';
import { PgRecords } from './modules/records/infrastructure/pg-records.js';
import { registerRecordRoutes } from './modules/records/http/routes.js';

export const serviceName = 'sample';
export const consumerName = `${serviceName}-records`;
const recordEvent = recordChangedEvent(serviceName);

export function createSampleService(
  options: ReturnType<typeof env.read>,
  database: ServiceDatabase,
  logger: ReturnType<typeof createLogger>,
): ServiceDefinition {
  const controller = new AbortController();
  const { signal } = controller;
  const dependencies = createDependencies(options);
  const records = new PgRecords(database, recordEvent);
  const writer = new SaveRecord(records);
  const settings = new SettingsClient(
    new NatsSettingsTransport(
      () => dependencies.nats(false),
      options.WATCH_RETRY_MS,
      () => logger.log('warn', 'settings.invalid'),
    ),
    {
      reader: serviceName,
      appEnv: options.APP_ENV,
      warn: (event) => logger.log('warn', event),
    },
  );
  const workers: Promise<void>[] = [];
  let nats: NatsConnection | undefined;
  let consumerReady = false;
  let relayStopped = false;
  const failed = () => logger.log('error', 'service.backgroundFailed');

  return {
    routes(server) {
      registerRecordRoutes(server, writer, options.OPERATOR_TOKEN);
    },
    async initialize() {
      await database.execute(sql`SELECT 1 FROM records LIMIT 1`);
      await dependencies.redis.connect();
      nats = await dependencies.nats(true);
      const js = jetstream(nats, { timeout: options.STARTUP_TIMEOUT_MS });
      const consumer = await js.consumers.get('EVENTS', consumerName);
      await settings.start();
      consumerReady = true;
      workers.push(
        runOutbox(database, {
          signal,
          batchSize: options.OUTBOX_BATCH_SIZE,
          pollMs: options.OUTBOX_POLL_MS,
          decode: decodeOutboxEvent,
          send: (event) => publishEvent(js, event),
          failed,
        }).catch(() => {
          relayStopped = true;
          failed();
        }),
      );
      workers.push(
        (async () => {
          while (!signal.aborted) {
            try {
              consumerReady = true;
              await runConsumer(js, consumer, {
                signal,
                name: consumerName,
                maxDeliver: options.CONSUMER_MAX_DELIVER,
                retryMs: options.CONSUMER_RETRY_MS,
                failed,
                handle: (event) => records.project(event, consumerName),
              });
            } catch {
              consumerReady = false;
              failed();
              await waitBetweenRuns(options.CONSUMER_RETRY_MS, signal);
            }
          }
        })(),
      );
    },
    async isReady() {
      if (!nats || !consumerReady || !settings.ready || relayStopped)
        return false;
      await database.execute(sql`SELECT 1`);
      return checkDependencies(
        nats,
        dependencies.redis,
        options.STARTUP_TIMEOUT_MS,
      );
    },
    async stop() {
      controller.abort();
      settings.stop();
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
