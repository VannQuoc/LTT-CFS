import {
  audienceChangedPayload,
  communityAudienceChanged,
  communityPermissionsChanged,
  permissionsChangedPayload,
} from '@ltt/contracts';
import type { OutboxEvent } from '@ltt/service-kit';

export function communityEventSender(
  send: (event: OutboxEvent) => Promise<void>,
) {
  return async (event: OutboxEvent) => {
    switch (event.subject) {
      case communityPermissionsChanged:
        permissionsChangedPayload.parse(event.envelope.payload);
        break;
      case communityAudienceChanged:
        audienceChangedPayload.parse(event.envelope.payload);
        break;
      default:
        throw new Error('Chủ đề sự kiện Community không hợp lệ.');
    }
    await send(event);
  };
}
