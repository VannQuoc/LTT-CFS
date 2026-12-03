import { identitySessionRevoked } from '@ltt/contracts';
import { AckPolicy, jetstream } from '@nats-io/jetstream';
import type { NatsConnection } from '@nats-io/transport-node';

const subject = `evt.${identitySessionRevoked}`;

// A durable belongs to one live replica. Pulling from it on two replicas
// would distribute revocations between their independent in-memory indexes.
export async function openNatsSessionRevocations(
  nc: NatsConnection,
  durable: string,
  timeout: number,
) {
  const consumer = await jetstream(nc, { timeout }).consumers.get(
    'EVENTS',
    durable,
  );
  const { config } = await consumer.info(true);
  if (
    config.durable_name !== durable ||
    config.filter_subject !== subject ||
    config.ack_policy !== AckPolicy.Explicit ||
    config.deliver_subject ||
    config.max_deliver !== -1
  )
    throw new Error('Consumer thu hồi phiên không hợp lệ.');

  return {
    async run(options: {
      signal: AbortSignal;
      heartbeatMs: number;
      handle(event: unknown): Promise<void>;
      caughtUp(observedAt: number): void;
      stale(): void;
    }) {
      const { signal, heartbeatMs } = options;
      const messages = await consumer.consume({
        max_messages: 1,
        idle_heartbeat: heartbeatMs,
        expires: heartbeatMs * 2,
        abort_on_missing_resource: true,
      });
      let active = true;
      const stop = () => {
        active = false;
        options.stale();
        void messages.close();
      };
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      async function checkBacklog() {
        const observedAt = performance.now();
        const info = await consumer.info();
        if (active && info.num_pending === 0 && info.num_ack_pending === 0)
          options.caughtUp(observedAt);
      }
      const monitor = (async () => {
        for await (const status of await messages.status()) {
          if (status.type === 'heartbeats_missed') return stop();
          // Pull heartbeats are handled internally by nats.js. Each new pull
          // also gives an opportunity to check an otherwise idle stream.
          if (status.type === 'next' || status.type === 'heartbeat')
            await checkBacklog();
        }
      })().catch(stop);
      try {
        await checkBacklog();
        for await (const message of messages) {
          signal.throwIfAborted();
          if (message.subject !== subject)
            throw new Error('Sai subject thu hồi phiên.');
          await options.handle(message.json());
          if (!(await message.ackAck({ timeout })))
            throw new Error('JetStream chưa xác nhận ACK thu hồi.');
          if (message.info.pending === 0) await checkBacklog();
        }
        signal.throwIfAborted();
        throw new Error('Consumer thu hồi phiên đã đóng.');
      } finally {
        stop();
        signal.removeEventListener('abort', stop);
        await messages.close();
        await monitor;
      }
    },
  };
}
