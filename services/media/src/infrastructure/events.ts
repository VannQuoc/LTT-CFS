import { z } from 'zod';
import {
  contentActivitySubjects,
  campusMediaPublished,
  campusMediaRemoved,
  campusMediaTarget,
  contentItemExpired,
  identityUserErased,
  mediaPostPayload,
  mediaPostPublished,
  messagingEventPayload,
  messagingSubjects,
  moderationCaseClosed,
  moderationCaseClosedPayload,
  moderationCaseOpened,
  moderationCaseOpenedPayload,
  userErasureEnvelope,
} from '@ltt/contracts';
import type { PgMedia } from './pg-media.js';

const envelope = z.object({
  event_id: z.uuid(),
  entity_id: z.uuid(),
  version: z.int().positive().optional(),
  payload: z.unknown(),
});

export function consumeMedia(media: PgMedia) {
  return async (event: unknown, subject: string) => {
    const data = envelope.parse(event);
    switch (subject.slice('evt.'.length)) {
      case messagingSubjects.sent: {
        const { messageId, mediaId, expiresAt } = messagingEventPayload.parse(
          data.payload,
        );
        if (messageId && mediaId && data.version)
          await media.publish(
            data.event_id,
            messageId,
            expiresAt ? 'ephemeral' : 'private',
            expiresAt ?? null,
            data.version,
          );
        return;
      }
      case messagingSubjects.recalled: {
        const { messageId, mediaId } = messagingEventPayload.parse(
          data.payload,
        );
        if (messageId && mediaId && data.version)
          await media.publish(
            data.event_id,
            messageId,
            'hidden',
            null,
            data.version,
          );
        return;
      }
      case messagingSubjects.purged: {
        const { messageId, mediaId } = messagingEventPayload.parse(
          data.payload,
        );
        if (messageId && mediaId)
          await media.removeTarget(data.event_id, messageId);
        return;
      }
      case campusMediaPublished: {
        const { targetId } = campusMediaTarget.parse(data.payload);
        await media.publish(data.event_id, targetId, 'private', null, 1);
        return;
      }
      case campusMediaRemoved: {
        const { targetId } = campusMediaTarget.parse(data.payload);
        await media.removeTarget(data.event_id, targetId);
        return;
      }
      case mediaPostPublished: {
        const input = mediaPostPayload.parse(data.payload);
        await media.publish(
          data.event_id,
          input.targetId,
          input.scope,
          input.expiresAt,
          input.revision,
        );
        return;
      }
      case moderationCaseOpened: {
        const input = moderationCaseOpenedPayload.parse(data.payload);
        if (input.targetType === 'post' && input.evidenceAvailable)
          await media.hold(input.caseId, input.targetId, data.event_id);
        return;
      }
      case moderationCaseClosed: {
        const input = moderationCaseClosedPayload.parse(data.payload);
        await media.close(
          data.event_id,
          input.caseId,
          input.outcome === 'violation',
          input.closedAt,
        );
        return;
      }
      case contentActivitySubjects.post_deleted:
      case contentItemExpired:
        await media.removeTarget(data.event_id, data.entity_id);
        return;
      case identityUserErased:
        await media.erase(
          data.event_id,
          userErasureEnvelope.parse(event).payload.userId,
        );
        return;
      default:
        throw new Error('Chủ đề Media không hợp lệ.');
    }
  };
}
