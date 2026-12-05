import {
  erasureCompletionSubjects,
  erasureParticipants,
  userErasureEnvelope,
} from '@ltt/contracts';
import type { ErasureParticipant, EventEnvelope } from '@ltt/contracts';

export const completionConsumer = 'identity-erasure-completions';

export async function receiveCompletion(
  store: {
    recordCompletion(
      userId: string,
      service: ErasureParticipant,
    ): Promise<boolean>;
  },
  ignored: () => void,
  event: EventEnvelope,
  subject: string,
) {
  const service = erasureParticipants.find(
    (name) => `evt.${erasureCompletionSubjects[name]}` === subject,
  );
  if (!service) throw new Error('Chủ đề báo hoàn tất xoá không hợp lệ.');
  const {
    payload: { userId },
  } = userErasureEnvelope.parse(event);
  if (!(await store.recordCompletion(userId, service))) ignored();
}
