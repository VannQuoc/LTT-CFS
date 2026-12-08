import { identityUserErased } from '@ltt/contracts';
import { deliverNotices } from '../application/consume.js';
import type { NotificationConsumerStore } from '../application/consume.js';
import type {
  NotificationTypeRegistry,
  ResolveReports,
} from '../domain/notification-types.js';

export function consumeNotifications(
  store: NotificationConsumerStore,
  registry: NotificationTypeRegistry,
  loadReports: ResolveReports,
  eligible: (id: string) => Promise<boolean>,
  window: () => number,
  pushEnabled: boolean,
) {
  return async (event: unknown, subject: string) => {
    const name = subject.slice('evt.'.length);
    if (name === identityUserErased) return store.erase(event);
    const type = registry.get(name);
    if (!type) throw new Error('Chủ đề thông báo không hợp lệ.');
    const { eventId, notices } = await type.resolve(event, loadReports);
    await deliverNotices(
      store,
      eligible,
      type.type,
      eventId,
      notices,
      window(),
      pushEnabled && type.channels.includes('push'),
    );
  };
}
