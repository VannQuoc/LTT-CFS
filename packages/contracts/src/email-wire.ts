import { z } from 'zod';
import { activityNoticeType } from './notification-wire.js';

export const notificationEmailType = z.enum([
  ...activityNoticeType.exclude(['timetable_changed']).options,
  'case_outcome',
  'appeal_decision',
]);
export type NotificationEmailType = z.infer<typeof notificationEmailType>;

const emailKeys = {
  comment: 'comment',
  reply: 'reply',
  reaction: 'reaction',
  mention: 'mention',
  post_removed: 'postRemoved',
  follow: 'follow',
  friend_request: 'friendRequest',
  friend_accept: 'friendAccept',
  join_approved: 'joinApproved',
  join_rejected: 'joinRejected',
  place_approved: 'placeApproved',
  place_rejected: 'placeRejected',
  case_outcome: 'caseOutcome',
  appeal_decision: 'appealDecision',
} as const satisfies Record<NotificationEmailType, string>;

export type NotificationEmailPreference =
  `notification.email.${(typeof emailKeys)[NotificationEmailType]}`;

export function notificationEmailPreference<T extends NotificationEmailType>(
  type: T,
) {
  return `notification.email.${emailKeys[type]}` as const;
}

export const notificationEmailRecipient = z.strictObject({
  recipient: z.uuid(),
  type: notificationEmailType,
});
export const notificationEmailDelivery = notificationEmailRecipient.extend({
  id: z.uuid(),
});
export const notificationEmailResult = z.strictObject({
  status: z.enum(['sent', 'skipped', 'limited']),
});
export const unsubscribeToken = z
  .string()
  .max(310)
  .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u);
export const notificationUnsubscribeInput = z.strictObject({
  token: unsubscribeToken,
});
export const resendWebhookBodyCeilingBytes = 65_536;
export const resendWebhookInput = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u),
  timestamp: z.string().regex(/^\d{1,12}$/u),
  signature: z.string().min(1).max(1024),
  payload: z
    .base64()
    .min(1)
    .max(4 * Math.ceil(resendWebhookBodyCeilingBytes / 3)),
});

export const emailRoutes = {
  webhook: {
    method: 'POST',
    path: '/internal/v1/email/resend/webhook',
    target: 'identity',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  verifyUnsubscribe: {
    method: 'POST',
    path: '/internal/v1/email/unsubscribe/verify',
    target: 'identity',
    permission: 'PUBLIC',
    callers: ['gateway'],
  },
  unsubscribe: {
    method: 'POST',
    path: '/internal/v1/settings/email/unsubscribe',
    target: 'settings',
    permission: 'SERVICE',
    callers: ['gateway'],
  },
  deliver: {
    method: 'POST',
    path: '/internal/v1/email/notification',
    target: 'identity',
    permission: 'SERVICE',
    callers: ['notification'],
  },
} as const;

export const emailPaths = {
  webhook: '/api/v1/email/resend/webhook',
  unsubscribe: '/api/v1/email/unsubscribe',
} as const;
