import { portOf, startNats, startPostgres, startValkey } from './containers.js';

export async function p0Fixture(cleanup: AsyncDisposableStack) {
  const pg = await startPostgres();
  cleanup.defer(async () => {
    await pg.stop();
  });
  const nats = await startNats();
  cleanup.defer(async () => {
    await nats.stop();
  });
  const valkey = await startValkey();
  cleanup.defer(async () => {
    await valkey.stop();
  });

  return {
    APP_ENV: 'dev' as const,
    HTTP_HOST: '127.0.0.1',
    HTTP_PORT: 3000,
    LOG_LEVEL: 'silent' as const,
    DATABASE_URL: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    DB_POOL_MAX: 4,
    NATS_URL: `nats://${portOf(nats, 4222)}`,
    NATS_CREDS: undefined,
    VALKEY_URL: `redis://${portOf(valkey, 6379)}`,
    VALKEY_PASSWORD: undefined,
    OTLP_TRACES_URL: undefined,
    STARTUP_TIMEOUT_MS: 1000,
    SHUTDOWN_TIMEOUT_MS: 20_000,
    OPERATOR_TOKEN: 'test-only-operator-token-0123456789',
    OUTBOX_BATCH_SIZE: 10,
    OUTBOX_POLL_MS: 1000,
  };
}
