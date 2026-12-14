import { z } from 'zod';
import { createGatewayRequest, json } from './p1-client';

// docs/api/realtime.md (hợp đồng gốc: packages/contracts realtime-wire.ts).
// Frame và trang đồng bộ chỉ mang định danh và số thứ tự; nội dung đọc qua HTTP.
export const realtimeUpdate = z.object({
  pts: z.int().positive(),
  type: z.string(),
  conversationId: z.string(),
  messageId: z.string().optional(),
  seq: z.int().nonnegative().optional(),
  userId: z.string().optional(),
  delivered: z.int().nonnegative().optional(),
  seen: z.int().nonnegative().optional(),
});
const ticket = z.object({ ticket: z.string(), expiresAt: z.string() });
const sync = z.object({
  items: z.array(realtimeUpdate),
  pts: z.int().nonnegative(),
  more: z.boolean(),
  reset: z.boolean(),
});

export type RealtimeUpdate = z.output<typeof realtimeUpdate>;
export type RealtimeSync = z.output<typeof sync>;

export function createRealtimeClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  return {
    ticket: () => read('/v1/realtime/tickets', ticket, json({})),
    sync: (since: number) =>
      read(withQuery('/v1/realtime/sync', { since: String(since) }), sync),
  };
}

export type RealtimeClient = ReturnType<typeof createRealtimeClient>;
