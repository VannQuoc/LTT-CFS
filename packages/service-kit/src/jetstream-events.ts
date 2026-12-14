import {
  erasureCompletionSubjects,
  eventEnvelope,
  userErasureEnvelope,
} from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';
import { headers } from '@nats-io/transport-node';
import type { NatsConnection } from '@nats-io/transport-node';
import { jetstream } from '@nats-io/jetstream';
import type { Consumer, JetStreamClient } from '@nats-io/jetstream';
import { SpanKind } from '@opentelemetry/api';
import { z } from 'zod';
import { waitBetweenRuns } from './dependencies.js';
import { consumerEnv } from './service-env.js';
import { captureTrace, traceMessage, trustedRequestId } from './trace.js';
import type { TraceCarrier } from './trace.js';

export type OutboxEvent = {
  subject: string;
  envelope: EventEnvelope;
  trace: TraceCarrier;
};

const traceCarrier = z.object({
  request_id: z.string().optional(),
  traceparent: z.string().optional(),
  tracestate: z.string().optional(),
});

export function decodeOutboxEvent(
  subject: string,
  envelope: unknown,
  carrier: unknown,
): OutboxEvent {
  const completion = Object.values(erasureCompletionSubjects).some(
    (value) => value === subject,
  );
  if (
    !completion &&
    !/^[a-z][a-z0-9-]*\.[a-z]+\.[a-z]+\.v[1-9]\d*$/.test(subject)
  ) {
    throw new Error('Tên sự kiện không hợp lệ.');
  }
  const parsed = traceCarrier.parse(carrier);
  return {
    subject,
    envelope: completion
      ? userErasureEnvelope.parse(envelope)
      : eventEnvelope.parse(envelope),
    trace: {
      ...(parsed.request_id && { request_id: parsed.request_id }),
      ...(parsed.traceparent && { traceparent: parsed.traceparent }),
      ...(parsed.tracestate && { tracestate: parsed.tracestate }),
    },
  };
}

export async function publishEvent(js: JetStreamClient, event: OutboxEvent) {
  await traceMessage(
    event.subject,
    event.trace,
    SpanKind.PRODUCER,
    async () => {
      const carrier = captureTrace(event.trace.request_id);
      const hdrs = headers();
      for (const [key, value] of Object.entries(carrier)) hdrs.set(key, value);
      await js.publish(`evt.${event.subject}`, JSON.stringify(event.envelope), {
        msgID: event.envelope.event_id,
        headers: hdrs,
      });
    },
  );
}

export function createEventPublisher(
  connection: NatsConnection,
  timeout: number,
) {
  const js = jetstream(connection, { timeout });
  return (event: OutboxEvent) => publishEvent(js, event);
}

export async function runConsumer(
  js: JetStreamClient,
  consumer: Consumer,
  options: {
    signal: AbortSignal;
    name: string;
    maxDeliver: number;
    retryMs: number;
    failed: () => void;
    handle: (event: EventEnvelope, subject: string) => Promise<void | number>;
  },
) {
  const messages = await consumer.consume({ max_messages: 1 });
  const stop = () => {
    void messages.close();
  };
  options.signal.addEventListener('abort', stop, { once: true });
  if (options.signal.aborted) stop();
  try {
    for await (const message of messages) {
      if (options.signal.aborted) break;
      try {
        const id = trustedRequestId(message.headers?.get('request_id'));
        const traceparent = message.headers?.get('traceparent');
        const tracestate = message.headers?.get('tracestate');
        const carrier = {
          ...(id && { request_id: id }),
          ...(traceparent && { traceparent }),
          ...(tracestate && { tracestate }),
        };
        const deferMs = await traceMessage(
          `${options.name} process`,
          carrier,
          SpanKind.CONSUMER,
          () =>
            options.handle(
              eventEnvelope.parse(message.json()),
              message.subject,
            ),
        );
        if (typeof deferMs === 'number' && deferMs > 0) message.nak(deferMs);
        else message.ack();
      } catch {
        options.failed();
        if (message.info.deliveryCount < options.maxDeliver) {
          message.nak(options.retryMs);
          continue;
        }
        // Keep source coordinates, without copying unvalidated or sensitive payloads.
        await js.publish(
          `dlq.${options.name}`,
          JSON.stringify({
            stream: message.info.stream,
            sequence: message.info.streamSequence,
          }),
          { msgID: `dlq-${options.name}-${message.info.streamSequence}` },
        );
        message.term();
      }
    }
    if (!options.signal.aborted) throw new Error('NATS consumer đã đóng.');
  } finally {
    options.signal.removeEventListener('abort', stop);
    await messages.close();
  }
}

export async function runDurableConsumer(
  connection: NatsConnection,
  options: Omit<Parameters<typeof runConsumer>[2], 'retryMs' | 'maxDeliver'> & {
    timeout: number;
    retryMs: number | undefined;
    maxDeliver: number | undefined;
  },
) {
  const js = jetstream(connection, { timeout: options.timeout });
  const retryMs =
    options.retryMs ?? consumerEnv.CONSUMER_RETRY_MS.schema.parse(undefined);
  const maxDeliver =
    options.maxDeliver ??
    consumerEnv.CONSUMER_MAX_DELIVER.schema.parse(undefined);
  while (!options.signal.aborted) {
    try {
      const consumer = await js.consumers.get('EVENTS', options.name);
      await runConsumer(js, consumer, { ...options, retryMs, maxDeliver });
    } catch {
      if (options.signal.aborted) return;
      options.failed();
      await waitBetweenRuns(retryMs, options.signal);
    }
  }
}
