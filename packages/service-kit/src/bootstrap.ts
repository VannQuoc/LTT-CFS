import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { FastifyInstance } from 'fastify';
import { EnvError } from './env.js';
import { createLogger } from './logger.js';
import {
  registerHttpTracing,
  startTracing,
  trustedRequestId,
} from './trace.js';

declare module 'fastify' {
  interface FastifyContextConfig {
    logFailureContext?: boolean;
    permission?: string;
  }
}

class ServiceModule {}
Module({})(ServiceModule);

type ServiceLifecycle = {
  initialize(): Promise<void>;
  isReady(): Promise<boolean>;
  stop(): Promise<void>;
  close(): Promise<void>;
};

export type ServiceDefinition = ServiceLifecycle & {
  routes(server: FastifyInstance): void;
};

export function authenticateBearer(token: string) {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  const expected = hash(`Bearer ${token}`);
  return (header: string | undefined) =>
    header !== undefined && timingSafeEqual(hash(header), expected);
}

export async function createServiceApp(
  service: ServiceDefinition,
  logger: ReturnType<typeof createLogger>,
  initializing?: () => void,
) {
  const adapter = new FastifyAdapter({
    genReqId: (request: IncomingMessage) =>
      trustedRequestId(request.headers['x-request-id']) ?? randomUUID(),
    requestIdHeader: false,
    return503OnClosing: true,
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    ServiceModule,
    adapter,
    {
      logger: false,
      abortOnError: false,
    },
  );
  const server: FastifyInstance = adapter.getInstance();
  let initialized = false;
  let closing: Promise<void> | undefined;
  let draining = false;

  registerHttpTracing(server, logger);
  server.addHook('onRoute', ({ config }) => {
    if (typeof config?.permission !== 'string')
      throw new Error('Route thiếu cờ quyền.');
  });
  server.setErrorHandler((error, _request, reply) => {
    const status =
      error instanceof Error && 'statusCode' in error
        ? error.statusCode
        : undefined;
    const clientError =
      typeof status === 'number' && status >= 400 && status < 500;
    void reply.code(clientError ? status : 500).send({
      code: clientError ? 'invalid_request' : 'internal_error',
    });
  });
  server.get(
    '/health/live',
    { config: { permission: 'PUBLIC' } },
    async () => ({ ok: true }),
  );
  server.get(
    '/health/ready',
    { config: { permission: 'PUBLIC' } },
    async (_request, reply) => {
      const ok =
        initialized &&
        !draining &&
        (await service.isReady().catch(() => false));
      return reply.code(ok ? 200 : 503).send({ ok });
    },
  );
  server.addHook('onRequest', async (request, reply) => {
    if (
      draining &&
      request.routeOptions.url !== '/health/live' &&
      request.routeOptions.url !== '/health/ready'
    ) {
      return reply.code(503).send({ code: 'service_unavailable' });
    }
  });
  function close(drainMs = 20_000) {
    draining = true;
    closing ??= (async () => {
      const force = setTimeout(
        () => server.server.closeAllConnections(),
        drainMs,
      );
      force.unref();
      try {
        await app.close();
      } finally {
        clearTimeout(force);
        try {
          await service.stop();
        } finally {
          await service.close();
        }
      }
    })();
    return closing;
  }

  try {
    service.routes(server);
    await app.init();
    initializing?.();
    await service.initialize();
    initialized = true;
    return { app, server, close };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

type RunOptions = {
  name: string;
  host: string;
  port: number;
  logLevel: Parameters<typeof createLogger>[0];
  traceUrl?: string | undefined;
  drainMs: number;
  create(logger: ReturnType<typeof createLogger>): ServiceDefinition;
};

export async function bootstrap(configure: () => RunOptions) {
  let stopTracing: (() => Promise<void>) | undefined;
  let running: Awaited<ReturnType<typeof createServiceApp>> | undefined;
  let phase = 'configure';
  try {
    const options = configure();
    phase = 'create';
    const logger = createLogger(options.logLevel);
    stopTracing = startTracing(options.name, options.traceUrl);
    running = await createServiceApp(options.create(logger), logger, () => {
      phase = 'initialize';
    });
    phase = 'listen';
    await running.app.listen(options.port, options.host);
    logger.log('info', 'service.started');
    const terminate = () => {
      process.off('SIGTERM', terminate);
      process.off('SIGINT', terminate);
      const deadline = setTimeout(() => process.exit(1), options.drainMs);
      void running
        ?.close(options.drainMs)
        .then(stopTracing)
        .then(() => logger.log('info', 'service.stopped'))
        .catch(() => {
          process.exitCode = 1;
        })
        .finally(() => clearTimeout(deadline));
    };
    process.once('SIGTERM', terminate);
    process.once('SIGINT', terminate);
  } catch (error) {
    await running?.close().catch(() => {});
    await stopTracing?.().catch(() => {});
    process.stderr.write(
      error instanceof EnvError
        ? `${error.message}\n`
        : 'Không khởi động được service.\n',
    );
    if (!(error instanceof EnvError)) {
      const name =
        error instanceof Error &&
        /^(?:Error|TypeError|RangeError|ReferenceError|SyntaxError|URIError|EvalError|AggregateError|AbortError|TimeoutError|ConnectionError|RequestError|NatsError)$/u.test(
          error.name,
        )
          ? error.name
          : 'Error';
      const code =
        error instanceof Error &&
        'code' in error &&
        typeof error.code === 'string' &&
        /^[A-Z0-9][A-Z0-9_]{1,23}$/u.test(error.code)
          ? error.code
          : undefined;
      process.stderr.write(
        JSON.stringify({ phase, name, ...(code && { code }) }) + '\n',
      );
    }
    process.exitCode = 1;
  }
}
