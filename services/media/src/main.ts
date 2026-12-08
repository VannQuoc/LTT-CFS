import { openPostgres } from '@ltt/db-kit';
import type { DatabaseFactory } from '@ltt/db-kit';
import { bootstrap } from '@ltt/service-kit';
import { createMediaService } from './app.module.js';
import { env } from './env.js';

export function startService(openDatabase: DatabaseFactory = openPostgres) {
  return bootstrap(() => {
    const options = env.read();
    return {
      name: options.MEDIA_ROLE === 'worker' ? 'media-worker' : 'media',
      host: options.HTTP_HOST,
      port: options.HTTP_PORT,
      logLevel: options.LOG_LEVEL,
      traceUrl: options.OTLP_TRACES_URL,
      drainMs: options.SHUTDOWN_TIMEOUT_MS,
      create: (logger) =>
        createMediaService(
          options,
          openDatabase({
            connectionString: options.DATABASE_URL,
            maxConnections: options.DB_POOL_MAX,
            maxWaiting: options.DB_POOL_MAX_WAITING,
            timeoutMs: options.DB_POOL_TIMEOUT_MS,
            idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
            onConnectionError: () =>
              logger.log('warn', 'database.connectionLost'),
          }),
          logger,
        ),
    };
  });
}

if (import.meta.main) await startService();
