import { z } from 'zod';

export const eventEnvelope = z.object({
  event_id: z.uuid(),
  entity_id: z.string().min(1),
  version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  payload: z.json(),
  occurred_at: z.iso.datetime().optional(),
});

export type EventEnvelope = z.output<typeof eventEnvelope>;
export function recordChangedEvent(service: string) {
  if (!/^[a-z][a-z0-9-]*$/.test(service))
    throw new Error('Tên service không hợp lệ.');
  return `${service}.record.changed.v1` as const;
}
export const sampleRecordPayload = z.object({
  label: z.string().trim().min(1).max(120),
});

export const communityPermissionsChanged = 'community.permissions.changed.v1';
export const communityAccountPermissionsChanged =
  'community.manager.changed.v1';
export const accountPermissionsChangedPayload = z.strictObject({
  accountId: z.uuid(),
  userId: z.uuid(),
});

export const communityAudienceChanged = 'community.audience.changed.v1';

export const permissionsChangedPayload = z.strictObject({
  groupId: z.uuid(),
  schoolId: z.uuid(),
  userIds: z.array(z.uuid()).max(500),
});

export const audienceChangedPayload = z.strictObject({ userId: z.uuid() });

export const contentActivitySubjects = {
  comment: 'content.comment.created.v1',
  mention: 'content.mention.created.v1',
  reply: 'content.reply.created.v1',
  reaction: 'content.reaction.added.v1',
  post_removed: 'content.post.removed.v1',
  post_deleted: 'content.post.deleted.v1',
} as const;

export const communityActivitySubjects = {
  follow: 'community.follow.created.v1',
  friend_request: 'community.friend.requested.v1',
  friend_accept: 'community.friend.accepted.v1',
  join_approved: 'community.join.approved.v1',
  join_rejected: 'community.join.rejected.v1',
} as const;

export const moderationActivitySubject = 'moderation.appeal.decided.v1';

export const activityReference = z.strictObject({ id: z.uuid() });
export const communityActivityPayload = z.strictObject({
  id: z.uuid(),
  recipientId: z.uuid(),
  actorId: z.uuid(),
});

export function activityEvent<
  P extends z.output<typeof activityReference> & Record<string, string>,
>(
  eventId: string,
  subject: string,
  payload: P,
  occurredAt = new Date().toISOString(),
) {
  return {
    subject,
    envelope: {
      event_id: eventId,
      entity_id: payload.id,
      version: 1,
      occurred_at: occurredAt,
      payload,
    },
    trace: {},
  };
}
