'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { notificationClient, useSession } from '@/features/auth';
import type { NotificationItem } from '@/shared/api/notification-client';

export const notificationsKey = ['notifications'] as const;
export const unreadKey = ['notifications', 'unread'] as const;
export const listKey = ['notifications', 'list'] as const;

type Page = { items: NotificationItem[]; nextCursor: string | null };

/**
 * Số chưa đọc cho chuông. Chưa có kênh realtime (WebSocket thuộc P2) nên tải lại
 * khi mở trang hoặc quay lại tab, không hỏi định kỳ.
 */
export function useUnreadCount() {
  const session = useSession();
  return useQuery({
    queryKey: unreadKey,
    queryFn: ({ signal }) => notificationClient.unread(signal),
    enabled: Boolean(session),
    select: (data) => data.count,
    refetchOnWindowFocus: 'always',
  });
}

/** Đánh dấu đã đọc ngay trên giao diện, lỗi thì tải lại từ máy chủ. */
export function useMarkRead() {
  const client = useQueryClient();

  function patch(read: (item: NotificationItem) => boolean) {
    const now = new Date().toISOString();
    let changed = 0;
    client.setQueryData<InfiniteData<Page>>(listKey, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => {
                if (item.readAt || !read(item)) return item;
                changed += 1;
                return { ...item, readAt: now };
              }),
            })),
          }
        : data,
    );
    client.setQueryData<{ count: number }>(unreadKey, (data) =>
      data ? { count: Math.max(0, data.count - changed) } : data,
    );
  }

  async function settle(action: Promise<unknown>) {
    try {
      await action;
    } catch {
      await client.invalidateQueries({ queryKey: notificationsKey });
    }
  }

  return {
    one(item: NotificationItem) {
      if (item.readAt) return;
      patch(({ id }) => id === item.id);
      void settle(notificationClient.markRead(item.id));
    },
    all() {
      patch(() => true);
      client.setQueryData<{ count: number }>(unreadKey, { count: 0 });
      return settle(notificationClient.markAllRead());
    },
  };
}
