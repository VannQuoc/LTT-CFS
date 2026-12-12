import { z } from 'zod';
import { createGatewayRequest, segment } from './p1-client';

// Schema phía client cho docs/api/notification.md. Thông báo không mang người
// thực hiện, chỉ có loại, đối tượng và số lượt gộp.
const notification = z.object({
  id: z.string(),
  type: z.string(),
  objectId: z.string(),
  outcome: z.string().nullable().optional(),
  count: z.int().positive().catch(1),
  updatedAt: z.iso.datetime({ offset: true }),
  readAt: z.iso.datetime({ offset: true }).nullable(),
});
const notificationPage = z.object({
  items: z.array(notification),
  nextCursor: z.string().nullable(),
});
const counted = z.object({ count: z.int().nonnegative() });

export type NotificationItem = z.output<typeof notification>;

export function createNotificationClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  const post = { method: 'POST' };
  return {
    list: (cursor?: string, signal?: AbortSignal) =>
      read(withQuery('/v1/notifications', { cursor }), notificationPage, {
        signal,
      }),
    unread: (signal?: AbortSignal) =>
      read('/v1/notifications/unread', counted, { signal }),
    markRead: (id: string) =>
      read('/v1/notifications/' + segment(id) + '/read', counted, post),
    markAllRead: () => read('/v1/notifications/read-all', counted, post),
  };
}

export type NotificationClient = ReturnType<typeof createNotificationClient>;
