import { z } from 'zod';
import { eventEnvelope } from './events.js';
import { erasureParticipants } from './identity-wire.js';

export const exportParticipants = erasureParticipants;
export type ExportParticipant = (typeof exportParticipants)[number];

export const identityExportRequested = 'identity.export.requested.v1';
export function exportCompletedSubject(service: ExportParticipant) {
  return `${service}.user.export.completed.v1` as const;
}

export const exportRequested = eventEnvelope.extend({
  entity_id: z.uuid(),
  payload: z.strictObject({
    userId: z.uuid(),
    deadline: z.iso.datetime(),
    campus: z.literal(true).optional(),
    messaging: z.literal(true).optional(),
  }),
});

export const exportCompleted = eventEnvelope.extend({
  entity_id: z.uuid(),
  payload: z.strictObject({}),
});

export const exportParams = z.strictObject({ id: z.uuid() });
export const exportState = z.strictObject({
  id: z.uuid(),
  status: z.enum(['pending', 'ready']),
  expiresAt: z.iso.datetime(),
});
export const exportDownload = z.strictObject({
  url: z.url({ protocol: /^https?$/u }),
});

export function exportObjectKey(
  id: string,
  entry: ExportParticipant | 'identity' | 'archive',
) {
  return `exports/${id}/${entry === 'archive' ? 'data.zip' : `${entry}.json`}`;
}
