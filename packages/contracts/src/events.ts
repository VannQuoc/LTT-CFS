import { z } from 'zod';

export const eventEnvelope = z.object({
  event_id: z.uuid(),
  entity_id: z.string().min(1),
  version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  payload: z.json(),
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
export const communityAudienceChanged = 'community.audience.changed.v1';

export const permissionsChangedPayload = z.strictObject({
  groupId: z.uuid(),
  schoolId: z.uuid(),
  userIds: z.array(z.uuid()).max(500),
});

export const audienceChangedPayload = z.strictObject({ userId: z.uuid() });
