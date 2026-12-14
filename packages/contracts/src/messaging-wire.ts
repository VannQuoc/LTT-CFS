import { z } from 'zod';

const id = z.uuid();
const empty = z.strictObject({});
const time = z.iso.datetime({ offset: true });
const seq = z.int().nonnegative();
const limit = z
  .string()
  .regex(/^[1-9]\d*$/u)
  .optional();
const conversation = z.strictObject({ conversationId: id });
const message = conversation.extend({ messageId: id });

export const messagingCreate = z.union([
  z.strictObject({ type: z.literal('direct'), userId: id }),
  z.strictObject({ type: z.literal('direct'), accountId: id }),
  z.strictObject({
    type: z.literal('group'),
    title: z.string().trim().min(1),
    userIds: z.array(id).min(1),
  }),
  z.strictObject({
    type: z.literal('group'),
    title: z.string().trim().min(1),
    accountIds: z.array(id).min(1),
  }),
]);
export const messagingSend = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('text'),
    clientMessageId: id,
    text: z.string().trim().min(1),
  }),
  z.strictObject({
    kind: z.literal('image'),
    clientMessageId: id,
    mediaId: id,
    viewOnce: z.literal(true).optional(),
  }),
]);
export const messagingReceipt = z
  .strictObject({ delivered: seq.optional(), seen: seq.optional() })
  .refine(
    ({ delivered, seen }) => delivered !== undefined || seen !== undefined,
  );
export const messagingPreferences = z
  .strictObject({
    archived: z.boolean().optional(),
    mutedUntil: time.nullable().optional(),
  })
  .refine(
    ({ archived, mutedUntil }) =>
      archived !== undefined || mutedUntil !== undefined,
  );
export const messagingDecision = z.strictObject({ accept: z.boolean() });
export const messagingParticipant = z.strictObject({
  accountId: id,
  handle: z.string(),
  displayName: z.string(),
  avatarMediaId: id.nullable(),
});
export const messagingConversation = z.strictObject({
  id,
  type: z.enum(['direct', 'group']),
  title: z.string().nullable(),
  peerId: id.nullable(),
  updatedAt: time,
  lastSeq: seq,
  delivered: seq,
  seen: seq,
  unread: seq,
  archived: z.boolean(),
  mutedUntil: time.nullable(),
  state: z.enum(['active', 'incoming', 'outgoing', 'left', 'rejected']),
  peer: messagingParticipant.optional(),
  members: z.array(messagingParticipant).optional(),
  participants: z.record(id, messagingParticipant).optional(),
});
export const messagingItem = z.strictObject({
  id,
  conversationId: id,
  seq: seq.positive(),
  senderId: id.nullable(),
  kind: z.enum(['text', 'image', 'recalled']),
  text: z.string().nullable(),
  mediaId: id.nullable(),
  viewOnce: z.literal(true).nullish(),
  viewOnceState: z.enum(['unopened', 'opened', 'expired']).nullish(),
  createdAt: time,
});
export const messagingPeersInput = z.union([
  z.strictObject({
    actorId: id,
    userIds: z.array(id).min(1),
    conversationRoster: z.literal(true).optional(),
  }),
  z.strictObject({ actorId: id, accountIds: z.array(id).min(1) }),
]);
export const messagingPeersResult = z.strictObject({
  peers: z.array(
    z.strictObject({
      userId: id,
      eligible: z.boolean(),
      blocked: z.boolean(),
      friends: z.boolean(),
      accountId: id.optional(),
      profile: messagingParticipant.optional(),
    }),
  ),
});
export const messagingPeersRoute = {
  method: 'POST',
  path: '/internal/v1/community/messaging/peers',
  target: 'community',
  permission: 'SERVICE',
  callers: ['messaging'],
} as const;
export const messagingNotificationRecipients = {
  method: 'GET',
  path: '/internal/v1/messaging/notification-recipients',
  target: 'messaging',
  permission: 'SERVICE',
  callers: ['notification', 'realtime'],
} as const;
export const messagingNotificationQuery = z.strictObject({ messageId: id });
export const messagingNotificationResult = z.strictObject({
  userIds: z.array(id),
});

function route<P, Q, B, R>(
  method: 'GET' | 'POST' | 'PATCH',
  suffix: string,
  params: z.ZodType<P>,
  query: z.ZodType<Q>,
  body: z.ZodType<B>,
  result: z.ZodType<R>,
) {
  return {
    method,
    path: `/internal/v1/messaging${suffix}` as const,
    publicPath: `/api/v1/messaging${suffix}` as const,
    target: 'messaging',
    callers: ['gateway'],
    permission: 'OWN_SESSION',
    params,
    query,
    body,
    result,
  } as const;
}
export const messagingRoutes = {
  detail: route(
    'GET',
    '/conversations/:conversationId',
    conversation,
    empty,
    empty,
    messagingConversation,
  ),
  list: route(
    'GET',
    '/conversations',
    empty,
    z.strictObject({
      limit,
      cursor: id.optional(),
      archived: z.enum(['true', 'false']).optional(),
    }),
    empty,
    z.strictObject({
      items: z.array(messagingConversation),
      nextCursor: z.string().nullable(),
    }),
  ),
  create: route(
    'POST',
    '/conversations',
    empty,
    empty,
    messagingCreate,
    messagingConversation,
  ),
  messages: route(
    'GET',
    '/conversations/:conversationId/messages',
    conversation,
    z
      .strictObject({
        limit,
        before: z
          .string()
          .regex(/^[1-9]\d*$/u)
          .optional(),
        after: z.string().regex(/^\d+$/u).optional(),
      })
      .refine(
        ({ before, after }) => before === undefined || after === undefined,
      ),
    empty,
    z.strictObject({ items: z.array(messagingItem), nextSeq: seq.nullable() }),
  ),
  send: route(
    'POST',
    '/conversations/:conversationId/messages',
    conversation,
    empty,
    messagingSend,
    messagingItem,
  ),
  recall: route(
    'POST',
    '/conversations/:conversationId/messages/:messageId/recall',
    message,
    empty,
    empty,
    messagingItem,
  ),
  image: route(
    'GET',
    '/conversations/:conversationId/messages/:messageId/image',
    message,
    empty,
    empty,
    z.strictObject({ url: z.url() }),
  ),
  openOnce: route(
    'POST',
    '/conversations/:conversationId/messages/:messageId/open-once',
    message,
    empty,
    empty,
    z.strictObject({ url: z.url() }),
  ),
  receipt: route(
    'POST',
    '/conversations/:conversationId/receipts',
    conversation,
    empty,
    messagingReceipt,
    empty,
  ),
  receipts: route(
    'GET',
    '/conversations/:conversationId/receipts',
    conversation,
    empty,
    empty,
    z.strictObject({
      items: z.array(z.strictObject({ userId: id, seen: seq, delivered: seq })),
    }),
  ),
  preferences: route(
    'PATCH',
    '/conversations/:conversationId',
    conversation,
    empty,
    messagingPreferences,
    empty,
  ),
  decision: route(
    'POST',
    '/conversations/:conversationId/request',
    conversation,
    empty,
    messagingDecision,
    empty,
  ),
  leave: route(
    'POST',
    '/conversations/:conversationId/leave',
    conversation,
    empty,
    empty,
    empty,
  ),
};

export const messagingSubjects = {
  sent: 'messaging.message.sent.v1',
  recalled: 'messaging.message.recalled.v1',
  receipt: 'messaging.receipt.changed.v1',
  conversation: 'messaging.conversation.changed.v1',
  purged: 'messaging.message.purged.v1',
} as const;
export const messagingEventPayload = z.strictObject({
  conversationId: id,
  messageId: id.optional(),
  userId: id.optional(),
  mediaId: id.optional(),
  expiresAt: time.optional(),
  seq: seq.optional(),
  delivered: seq.optional(),
  seen: seq.optional(),
});
