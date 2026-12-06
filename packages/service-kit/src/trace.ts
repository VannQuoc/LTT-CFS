import {
  context,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
} from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import type { FastifyInstance } from 'fastify';
import type { createLogger } from './logger.js';

export type TraceCarrier = {
  request_id?: string;
  traceparent?: string;
  tracestate?: string;
};
const requestId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function startTracing(service: string, url?: string) {
  const manager = new AsyncLocalStorageContextManager().enable();
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': service }),
    ...(url && {
      spanProcessors: [
        new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url }) }),
      ],
    }),
  });
  context.setGlobalContextManager(manager);
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  trace.setGlobalTracerProvider(provider);
  return () => provider.shutdown();
}

export function captureTrace(id?: string): TraceCarrier {
  const carrier: TraceCarrier = {};
  propagation.inject(context.active(), carrier);
  if (id && requestId.test(id)) carrier.request_id = id;
  return carrier;
}

export function registerHttpTracing(
  server: FastifyInstance,
  logger: ReturnType<typeof createLogger>,
) {
  const spans = new WeakMap<
    object,
    ReturnType<ReturnType<typeof trace.getTracer>['startSpan']>
  >();
  server.addHook('onRequest', (request, reply, done) => {
    const parent = propagation.extract(ROOT_CONTEXT, request.headers);
    const span = trace
      .getTracer('ltt.http')
      .startSpan(
        `${request.method} ${request.routeOptions.url ?? 'unmatched'}`,
        { kind: SpanKind.SERVER },
        parent,
      );
    spans.set(request, span);
    reply.header('x-request-id', request.id);
    context.with(trace.setSpan(parent, span), done);
  });
  server.addHook('onResponse', (request, reply, done) => {
    const span = spans.get(request);
    span?.setAttribute('http.response.status_code', reply.statusCode);
    if (reply.statusCode >= 500) {
      span?.setStatus({ code: SpanStatusCode.ERROR });
      const traceId = span?.spanContext().traceId;
      logger.log(
        'error',
        'service.requestFailed',
        request.routeOptions.config.logFailureContext === false
          ? undefined
          : {
              request_id: request.id,
              ...(traceId && { trace_id: traceId }),
            },
      );
    }
    span?.end();
    done();
  });
  const end = (request: object, done: () => void) => {
    spans.get(request)?.end();
    done();
  };
  server.addHook('onRequestAbort', end);
  server.addHook('onTimeout', (request, _reply, done) => end(request, done));
}

export async function traceMessage<T>(
  name: string,
  carrier: TraceCarrier,
  kind: SpanKind.PRODUCER | SpanKind.CONSUMER,
  work: () => Promise<T>,
): Promise<T> {
  const parent = propagation.extract(ROOT_CONTEXT, carrier);
  return trace
    .getTracer('ltt.nats')
    .startActiveSpan(name, { kind }, parent, async (span) => {
      try {
        return await work();
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
}

export function trustedRequestId(value: unknown): string | undefined {
  return typeof value === 'string' && requestId.test(value) ? value : undefined;
}
