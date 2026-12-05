import { userErasureEnvelope } from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';

import type { EraseUser } from '../application/erasure.js';

export function receiveErasure(eraseUser: EraseUser, event: EventEnvelope) {
  const {
    event_id,
    payload: { userId },
  } = userErasureEnvelope.parse(event);
  return eraseUser(userId, event_id);
}
