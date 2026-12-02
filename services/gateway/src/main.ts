import { bootstrap } from '@ltt/service-kit';
import { createGatewayService, serviceName } from './app.module.js';
import { env } from './env.js';

if (import.meta.main)
  await bootstrap(() => {
    const options = env.read();
    return {
      name: serviceName,
      host: options.HTTP_HOST,
      port: options.HTTP_PORT,
      logLevel: options.LOG_LEVEL,
      traceUrl: options.OTLP_TRACES_URL,
      drainMs: options.SHUTDOWN_TIMEOUT_MS,
      create: createGatewayService,
    };
  });
