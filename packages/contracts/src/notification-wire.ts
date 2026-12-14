import { z } from 'zod';
import { moderationOutcome } from './moderation-wire.js';

export const contentNotificationRoute = {
  method: 'GET',
  path: '/internal/v1/content/notification-recipient',
  target: 'content',
  permission: 'SERVICE',
  callers: ['notification'],
} as const;

export const contentNotificationQuery = z.strictObject({
  id: z.uuid(),
  kind: z.enum(['comment', 'reply', 'reaction', 'post_removed', 'mention']),
});
export const contentNotificationResult = z.strictObject({
  notice: z
    .strictObject({
      recipientId: z.uuid(),
      objectId: z.uuid(),
      postId: z.uuid(),
    })
    .nullable(),
});

export const appealNotificationRoute = {
  ...contentNotificationRoute,
  path: '/internal/v1/moderation/appeal-notification',
  target: 'moderation',
} as const;

export const appealNotificationQuery = z.strictObject({ id: z.uuid() });
export const appealNotificationResult = z.strictObject({
  notice: z
    .strictObject({
      recipientId: z.uuid(),
      actorId: z.uuid(),
      objectId: z.uuid(),
      outcome: z.enum(['uphold', 'reduce', 'overturn']),
    })
    .nullable(),
});

const empty = z.strictObject({});
const id = z.strictObject({ id: z.uuid() });
const count = z.strictObject({ count: z.int().nonnegative() });
const notificationFields = {
  id: z.uuid(),
  objectId: z.uuid(),
  count: z.int().positive(),
  updatedAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
};
export const activityNoticeType = z.enum([
  'comment',
  'reply',
  'reaction',
  'mention',
  'post_removed',
  'follow',
  'friend_request',
  'friend_accept',
  'join_approved',
  'join_rejected',
  'place_approved',
  'place_rejected',
  'timetable_changed',
]);
export const notificationItem = z.discriminatedUnion('type', [
  z.strictObject({
    ...notificationFields,
    type: z.literal('message'),
    outcome: z.null(),
  }),
  z.strictObject({
    ...notificationFields,
    type: z.literal('case_outcome'),
    outcome: moderationOutcome,
  }),
  z.strictObject({
    ...notificationFields,
    type: activityNoticeType,
    outcome: z.null(),
  }),
  z.strictObject({
    ...notificationFields,
    type: z.literal('appeal_decision'),
    outcome: z.enum(['uphold', 'reduce', 'overturn']),
  }),
]);
export const notificationListQuery = z.strictObject({
  cursor: z.uuid().optional(),
  limit: z
    .string()
    .regex(/^[1-9][0-9]{0,8}$/u)
    .optional(),
});
export const notificationPage = z.strictObject({
  items: z.array(notificationItem),
  nextCursor: z.uuid().nullable(),
});

const endpointInput = z.strictObject({
  endpoint: z.url({ protocol: /^https$/u }).max(2048),
});
const pushKey = z.strictObject({ publicKey: z.string() });

function route<
  M extends 'GET' | 'POST',
  P extends string,
  Q extends z.ZodType,
  A extends z.ZodType,
  R extends z.ZodType,
>(method: M, suffix: P, query: Q, params: A, result: R) {
  return {
    method,
    path: `/internal/v1/notifications${suffix}`,
    publicPath: `/api/v1/notifications${suffix}`,
    target: 'notification',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
    query,
    params,
    body: empty,
    result,
  } as const;
}

export const notificationActivityHeader = 'x-ltt-notification-activity';

export const notificationRoutes = {
  pushKey: route('GET', '/push/key', empty, empty, pushKey),
  subscribe: {
    ...route('POST', '/push/subscribe', empty, empty, count),
    body: endpointInput,
  },
  unsubscribe: {
    ...route('POST', '/push/unsubscribe', empty, empty, count),
    body: endpointInput,
  },
  list: route('GET', '', notificationListQuery, empty, notificationPage),
  unread: route('GET', '/unread', empty, empty, count),
  readOne: route('POST', '/:id/read', empty, id, count),
  readAll: route('POST', '/read-all', empty, empty, count),
};
export const notificationRecipientQuery = z.strictObject({
  recipientId: z.uuid(),
  actorId: z.uuid().optional(),
});
export const notificationRecipientResult = z.strictObject({
  allowed: z.boolean(),
});
export const moderationNotificationQuery = z.strictObject({
  caseId: z.uuid(),
  closedAt: z.iso.datetime({ offset: true }),
});
export const moderationNotificationRecipients = z.strictObject({
  reports: z.array(
    z.strictObject({ recipientId: z.uuid(), reportId: z.uuid() }),
  ),
});
export const moderationNotificationRoute = {
  method: 'GET',
  path: '/internal/v1/moderation/notification-recipients',
  target: 'moderation',
  permission: 'SERVICE',
  callers: ['notification'],
} as const;
