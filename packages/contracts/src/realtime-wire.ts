import { z } from 'zod';

const id = z.uuid();
const empty = z.strictObject({});
export const realtimeTicket = z.strictObject({
  ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/u),
  expiresAt: z.iso.datetime(),
});
export const realtimePts = z.int().nonnegative();
export const realtimeUpdate = z.strictObject({
  pts: realtimePts.positive(),
  type: z.enum(['msg.new', 'msg.recalled', 'receipt', 'conversation']),
  conversationId: id,
  messageId: id.optional(),
  seq: z.int().nonnegative().optional(),
  userId: id.optional(),
  delivered: z.int().nonnegative().optional(),
  seen: z.int().nonnegative().optional(),
});
export const realtimeSync = z.strictObject({
  items: z.array(realtimeUpdate),
  pts: realtimePts,
  more: z.boolean(),
  reset: z.boolean(),
});
export const realtimeSyncQuery = z.strictObject({
  since: z.string().regex(/^\d+$/u),
});
export const realtimeTypingFrame = z.strictObject({
  t: z.literal('typing'),
  d: z.strictObject({ conversationId: id, active: z.boolean() }),
});
export const realtimeFrame = z.discriminatedUnion('t', [
  z.strictObject({
    t: z.literal('auth'),
    d: realtimeTicket.pick({ ticket: true }),
  }),
  z.strictObject({
    t: z.literal('presence.subscribe'),
    d: z.strictObject({ userIds: z.array(id) }),
  }),
  realtimeTypingFrame,
  z.strictObject({
    t: z.literal('conversation.watch'),
    d: z.strictObject({ conversationId: id.nullable() }),
  }),
  z.strictObject({ t: z.literal('ping') }),
]);
export const realtimeRoutes = {
  ticket: {
    method: 'POST',
    path: '/internal/v1/realtime/tickets',
    publicPath: '/api/v1/realtime/tickets',
    target: 'realtime',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
    params: empty,
    body: empty,
    query: empty,
    result: realtimeTicket,
  },
  sync: {
    method: 'GET',
    path: '/internal/v1/messaging/realtime/sync',
    publicPath: '/api/v1/realtime/sync',
    target: 'messaging',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
    params: empty,
    body: empty,
    query: realtimeSyncQuery,
    result: realtimeSync,
  },
} as const;
export const realtimeEventAudienceRoute = {
  method: 'POST',
  path: '/internal/v1/messaging/realtime/event',
  target: 'messaging',
  permission: 'SERVICE',
  callers: ['realtime'],
} as const;
export const realtimeEventAudienceInput = z.strictObject({ eventId: id });
export const realtimeEventAudience = z.strictObject({
  items: z.array(z.strictObject({ userId: id, update: realtimeUpdate })),
});
export const realtimeTypingAudienceRoute = {
  method: 'POST',
  path: '/internal/v1/messaging/realtime/typing',
  target: 'messaging',
  permission: 'SERVICE',
  callers: ['realtime'],
} as const;
export const realtimeTypingAudienceInput = z.strictObject({
  actorId: id,
  conversationId: id,
});
export const realtimeUsers = z.strictObject({ userIds: z.array(id) });
export const realtimePresenceRoute = {
  method: 'POST',
  path: '/internal/v1/community/realtime/presence',
  target: 'community',
  permission: 'SERVICE',
  callers: ['realtime'],
} as const;
export const realtimePresenceInput = realtimeUsers.extend({ actorId: id });
export const realtimeOfflineSubject = 'realtime.message.offline.v1';
export const realtimeOfflinePayload = z.strictObject({
  recipientId: id,
  messageId: id,
  conversationId: id,
});
