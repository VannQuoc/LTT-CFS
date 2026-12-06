import type { Notice, NotificationType } from '../domain/notification-types.js';

export interface NotificationConsumerStore {
  erase(event: unknown): Promise<void>;
  add(
    type: NotificationType['type'],
    eventId: string,
    notices: readonly Notice[],
    window: number,
    pushPending: boolean,
  ): Promise<void>;
}

export async function deliverNotices(
  store: NotificationConsumerStore,
  eligible: (userId: string) => Promise<boolean>,
  type: NotificationType['type'],
  eventId: string,
  notices: readonly Notice[],
  window: number,
  pushPending: boolean,
) {
  const allowed: Notice[] = [];
  for (const notice of notices) {
    if (await eligible(notice.recipientId)) allowed.push(notice);
  }
  await store.add(type, eventId, allowed, window, pushPending);
}
