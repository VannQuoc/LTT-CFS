import { randomUUID } from 'node:crypto';
import {
  internalRoutes,
  messagingEventPayload,
  messagingRoutes,
  messagingSend,
} from '@ltt/contracts';
import { expect, it } from 'vitest';
import { ReceiptBuffer } from '../src/application/receipt-buffer.js';

it('đăng ký quyền phiên và từ chối nội dung tin trong dữ liệu sự kiện', () => {
  for (const route of Object.values(messagingRoutes)) {
    expect(route.permission).toBe('OWN_SESSION');
    expect(internalRoutes.allows('messaging', route, 'gateway')).toBe(true);
    expect(internalRoutes.allows('messaging', route, 'notification')).toBe(
      false,
    );
  }
  expect(
    messagingEventPayload.safeParse({
      conversationId: randomUUID(),
      text: 'riêng tư',
    }).success,
  ).toBe(false);
  expect(
    messagingSend.safeParse({
      kind: 'image',
      clientMessageId: randomUUID(),
      mediaId: randomUUID(),
      text: 'thừa',
    }).success,
  ).toBe(false);
});

it('gộp biên nhận đúng hạn đầu tiên và giới hạn số hồ sơ chờ', () => {
  let now = 0;
  const queue = new ReceiptBuffer(() => now);
  const input = {
    conversationId: randomUUID(),
    userId: randomUUID(),
    delivered: 5,
    seen: 2,
  };
  expect(queue.add(input, 10, 1)).toBe(true);
  now = 8;
  expect(queue.add({ ...input, delivered: 3, seen: 4 }, 10, 1)).toBe(true);
  expect(queue.add({ ...input, userId: randomUUID() }, 10, 1)).toBe(false);
  expect(queue.take(1, false)).toEqual([]);
  now = 10;
  expect(queue.take(1, false)).toEqual([{ ...input, seen: 4, due: 10 }]);
});
