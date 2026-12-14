import { bootstrap } from '@ltt/service-kit';
import { createRealtimeService } from './runtime.js';
import { env } from './env.js';

export function startService() {
  return bootstrap(() => {
    const options = env.read();
    return {
      name: 'realtime',
      host: options.HTTP_HOST,
      port: options.HTTP_PORT,
      logLevel: options.LOG_LEVEL,
      traceUrl: options.OTLP_TRACES_URL,
      drainMs: options.SHUTDOWN_TIMEOUT_MS,
      create: (logger) => createRealtimeService(options, logger),
    };
  });
}

if (import.meta.main) await startService();
