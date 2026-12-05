import { randomUUID } from 'node:crypto';
import { runConsumer } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import {
  ledgerConsumer,
  writeLedgerEvent,
} from '../src/modules/erasure/infrastructure/object-ledger.js';

it('NAK khi PUT lỗi và chỉ ACK sau khi ghi lại đúng object với hạn khoá gốc', async () => {
  const userId = randomUUID();
  const payload = {
    userId,
    action: 'erased',
    at: '2026-12-05T11:00:00.000+07:00',
    dueAt: null,
  };
  const event = {
    event_id: randomUUID(),
    entity_id: userId,
    version: 42,
    payload,
  };
  const controller = new AbortController();
  const failed = vi.fn();
  const nak = vi.fn();
  const ack = vi.fn();
  const publish = vi.fn();
  const putObject = vi
    .fn()
    .mockRejectedValueOnce(new Error('B2 lỗi'))
    .mockImplementationOnce(async () => {
      expect(nak).toHaveBeenCalledExactlyOnceWith(50);
      expect(ack).not.toHaveBeenCalled();
    });
  const subject = 'evt.identity.erasure.logged.v1';
  const messages = {
    close: vi.fn(async () => {}),
    async *[Symbol.asyncIterator]() {
      for (const deliveryCount of [20, 21])
        yield { json: () => event, subject, info: { deliveryCount }, nak, ack };
      controller.abort();
    },
  };
  await runConsumer(
    { publish } as unknown as Parameters<typeof runConsumer>[0],
    { consume: async () => messages } as unknown as Parameters<
      typeof runConsumer
    >[1],
    {
      signal: controller.signal,
      name: ledgerConsumer,
      maxDeliver: Infinity,
      retryMs: 50,
      failed,
      handle: (received) => writeLedgerEvent({ putObject }, 120, received),
    },
  );
  expect(failed).toHaveBeenCalledOnce();
  expect(ack).toHaveBeenCalledOnce();
  expect(publish).not.toHaveBeenCalled();
  expect(putObject.mock.calls).toEqual(
    Array.from({ length: 2 }, () => [
      `ledger/${userId}/000000000042-erased.json`,
      JSON.stringify(payload),
      {
        contentType: 'application/json',
        lockUntil: new Date('2027-04-04T04:00:00.000Z'),
      },
    ]),
  );
});
