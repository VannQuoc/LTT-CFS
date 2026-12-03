import { bootstrap } from '@ltt/service-kit';
import { createGatewayService, serviceName } from './app.module.js';
import { createAuthRuntime } from './auth-runtime.js';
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
      create: (logger) =>
        createGatewayService({
          ...createAuthRuntime(options, logger),
          publicOrigin: options.PUBLIC_ORIGIN,
          trustedPeers: options.TRUSTED_TUNNEL_PEERS,
        }),
    };
  });
