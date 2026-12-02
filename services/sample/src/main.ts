import type { DatabaseFactory } from '@ltt/db-kit';
import { bootstrap } from '@ltt/service-kit';
import { createSampleService, serviceName } from './app.module.js';
import { env } from './env.js';

export function startService(openDatabase: DatabaseFactory) {
  return bootstrap(() => {
    const options = env.read();
    return {
      name: serviceName,
      host: options.HTTP_HOST,
      port: options.HTTP_PORT,
      logLevel: options.LOG_LEVEL,
      traceUrl: options.OTLP_TRACES_URL,
      drainMs: options.SHUTDOWN_TIMEOUT_MS,
      create: (logger) =>
        createSampleService(
          options,
          openDatabase({
            connectionString: options.DATABASE_URL,
            maxConnections: options.DB_POOL_MAX,
            timeoutMs: options.STARTUP_TIMEOUT_MS,
          }),
          logger,
        ),
    };
  });
}
