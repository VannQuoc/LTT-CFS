import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import type { DatabaseFactory } from '@ltt/db-kit';
import { portOf, startNats, startPostgres, startValkey } from './containers.js';

export async function p0Fixture(
  cleanup: AsyncDisposableStack,
  service: string,
  migrations: URL,
) {
  const pg = await startPostgres();
  cleanup.defer(async () => {
    await pg.stop();
  });
  const host = portOf(pg, 5432);
  const options = {
    maxConnections: service === 'settings' ? 2 : 4,
    maxWaiting: 16,
    timeoutMs: 1_000,
    idleTimeoutMs: 10_000,
  };
  const otherService = service === 'settings' ? 'sample' : 'settings';
  const password = randomUUID();
  const isolation = await provisionDatabase(options);
  const nats = await startNats();
  cleanup.defer(async () => {
    await nats.stop();
  });
  const valkey = await startValkey();
  cleanup.defer(async () => {
    await valkey.stop();
  });

  function databaseUrl(name: string, credentials: string) {
    return `postgres://${credentials}@${host}/${encodeURIComponent(name)}`;
  }

  async function provisionDatabase(
    pool: Omit<Parameters<DatabaseFactory>[0], 'connectionString'>,
  ) {
    const admin = (db: string) =>
      openPostgres({
        ...pool,
        connectionString: databaseUrl(db, 'ltt:test-only'),
      });
    const runtimeRole = sql.identifier(service);
    const database = admin('ltt');
    try {
      for (const name of [service, otherService]) {
        const role = sql.identifier(name);
        const rolePassword = name === service ? password : randomUUID();
        // PostgreSQL utility statements cannot bind parameters. UUIDs are safe SQL literals.
        await database.execute(
          sql`CREATE ROLE ${role} LOGIN PASSWORD ${sql.raw(`'${rolePassword}'`)}`,
        );
        await database.execute(
          sql`ALTER ROLE ${role} SET statement_timeout = '5s'`,
        );
        await database.execute(sql`CREATE DATABASE ${role}`);
        await database.execute(sql`REVOKE ALL ON DATABASE ${role} FROM PUBLIC`);
        await database.execute(
          sql`GRANT CONNECT ON DATABASE ${role} TO ${role}`,
        );
      }
    } finally {
      await database.close();
    }

    const migrationDatabase = admin(service);
    try {
      const files = await readdir(migrations);
      for (const name of files.filter((file) => file.endsWith('.sql')).sort()) {
        const migration = await readFile(new URL(name, migrations), 'utf8');
        await migrationDatabase.execute(sql.raw(migration));
      }
      await migrationDatabase.execute(
        sql`GRANT USAGE ON SCHEMA public TO ${runtimeRole}`,
      );
      await migrationDatabase.execute(sql`
        GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${runtimeRole}
      `);
      await migrationDatabase.execute(sql`
        GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${runtimeRole}
      `);
    } finally {
      await migrationDatabase.close();
    }

    const credentials = `${encodeURIComponent(service)}:${password}`;
    return {
      databaseOptions: {
        ...pool,
        connectionString: databaseUrl(service, credentials),
      },
      forbiddenDatabaseOptions: {
        ...pool,
        connectionString: databaseUrl(otherService, credentials),
      },
    };
  }

  return {
    ...isolation,
    APP_ENV: 'dev' as const,
    HTTP_HOST: '127.0.0.1',
    HTTP_PORT: 3000,
    LOG_LEVEL: 'silent' as const,
    DATABASE_URL: isolation.databaseOptions.connectionString,
    DB_POOL_MAX: options.maxConnections,
    DB_POOL_MAX_WAITING: options.maxWaiting,
    DB_POOL_TIMEOUT_MS: options.timeoutMs,
    DB_POOL_IDLE_TIMEOUT_MS: options.idleTimeoutMs,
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
