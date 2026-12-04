import { randomUUID } from 'node:crypto';
import {
  communityAudienceChanged,
  communityPermissionsChanged,
} from '@ltt/contracts';
import { decodeOutboxEvent } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { communityEventSender } from '../src/change-events.js';

it('chỉ gửi hai chủ đề Community với payload đúng hợp đồng', async () => {
  const send = vi.fn(async () => {});
  const publish = communityEventSender(send);
  const entity = randomUUID();
  const event = (subject: string, payload: object) =>
    decodeOutboxEvent(
      subject,
      {
        event_id: randomUUID(),
        entity_id: entity,
        version: 1,
        payload,
      },
      {},
    );
  const audience = event(communityAudienceChanged, { userId: entity });
  const permission = event(communityPermissionsChanged, {
    groupId: entity,
    schoolId: randomUUID(),
    userIds: [],
  });
  await expect(
    publish(event('community.record.changed.v1', {})),
  ).rejects.toThrow('Chủ đề sự kiện Community không hợp lệ.');
  await expect(
    publish(event(communityPermissionsChanged, {})),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await publish(audience);
  await publish(permission);
  expect(send.mock.calls).toEqual([[audience], [permission]]);
});
