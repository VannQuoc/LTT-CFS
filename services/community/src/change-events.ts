import { exportCompleted, exportCompletedSubject } from '@ltt/contracts';
import {
  accountPermissionsChangedPayload,
  audienceChangedPayload,
  communityAccountPermissionsChanged,
  communityActivityPayload,
  communityActivitySubjects,
  communityAudienceChanged,
  communityPermissionsChanged,
  erasureCompletionSubjects,
  userErasureEnvelope,
  permissionsChangedPayload,
} from '@ltt/contracts';
import type { OutboxEvent } from '@ltt/service-kit';

export function communityEventSender(
  send: (event: OutboxEvent) => Promise<void>,
) {
  return async (event: OutboxEvent) => {
    if (event.subject === exportCompletedSubject('community')) {
      exportCompleted.parse(event.envelope);
      return send(event);
    }
    switch (event.subject) {
      case communityAccountPermissionsChanged:
        accountPermissionsChangedPayload.parse(event.envelope.payload);
        break;
      case communityPermissionsChanged:
        permissionsChangedPayload.parse(event.envelope.payload);
        break;
      case communityAudienceChanged:
        audienceChangedPayload.parse(event.envelope.payload);
        break;
      case erasureCompletionSubjects.community:
        userErasureEnvelope.parse(event.envelope);
        break;
      default:
        if (
          Object.values<string>(communityActivitySubjects).includes(
            event.subject,
          )
        ) {
          communityActivityPayload.parse(event.envelope.payload);
          break;
        }
        throw new Error('Chủ đề sự kiện Community không hợp lệ.');
    }
    await send(event);
  };
}
