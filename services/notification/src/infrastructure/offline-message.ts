import {
  eventEnvelope,
  realtimeOfflinePayload,
  realtimeOfflineSubject,
} from '@ltt/contracts';
import type { NotificationType } from '../domain/notification-types.js';

export class OfflineMessage implements NotificationType {
  readonly subject = realtimeOfflineSubject;
  readonly type = 'message';
  readonly template = 'Tin nhắn mới';
  readonly channels = ['push', 'in_app'] as const;
  readonly pushPreference = 'notification.push.message';

  async resolve(raw: unknown) {
    const event = eventEnvelope.parse(raw);
    const { recipientId, conversationId } = realtimeOfflinePayload.parse(
      event.payload,
    );
    return {
      eventId: event.event_id,
      notices: [
        {
          recipientId,
          objectId: conversationId,
          outcome: null,
          occurredAt: event.occurred_at ?? new Date().toISOString(),
        },
      ],
    };
  }
}
