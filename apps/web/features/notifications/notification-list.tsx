'use client';

import {
  AtIcon,
  BellIcon,
  ChatCircleIcon,
  ChatsIcon,
  HandshakeIcon,
  HeartIcon,
  ProhibitIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { notificationClient } from '@/features/auth';
import type { NotificationItem } from '@/shared/api/notification-client';
import { fullTime, relativeTime } from '@/shared/lib/time';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { describeNotification } from './kinds';
import type { NotificationIcon } from './kinds';
import { listKey, useMarkRead, useUnreadCount } from './use-notifications';

const icons: Record<NotificationIcon, Icon> = {
  comment: ChatCircleIcon,
  reply: ChatsIcon,
  reaction: HeartIcon,
  removed: ProhibitIcon,
  follow: UserPlusIcon,
  friend: HandshakeIcon,
  group: UsersThreeIcon,
  shield: ShieldCheckIcon,
  mention: AtIcon,
  bell: BellIcon,
};

function Row({
  item,
  onOpen,
}: {
  item: NotificationItem;
  onOpen: (item: NotificationItem) => void;
}) {
  const { icon, text, href } = describeNotification(item);
  const IconComponent = icons[icon];
  const unread = !item.readAt;
  const body = (
    <>
      <span className="notice-icon" aria-hidden="true">
        <IconComponent size={20} weight={unread ? 'fill' : 'regular'} />
      </span>
      <span className="notice-text">
        {unread && <span className="sr-only">Chưa đọc. </span>}
        {text}
        <time dateTime={item.updatedAt} title={fullTime(item.updatedAt)}>
          {relativeTime(item.updatedAt)}
        </time>
      </span>
      {unread && <span className="notice-dot" aria-hidden="true" />}
    </>
  );
  return (
    <li className="notice" data-unread={unread || undefined}>
      {href ? (
        <ProgressLink
          href={href}
          className="notice-body"
          onClick={() => onOpen(item)}
        >
          {body}
        </ProgressLink>
      ) : (
        <button
          type="button"
          className="notice-body"
          onClick={() => onOpen(item)}
          aria-disabled={!unread || undefined}
        >
          {body}
        </button>
      )}
    </li>
  );
}

function ListSkeleton() {
  return (
    <ul
      className="notice-list"
      aria-busy="true"
      aria-label="Đang tải thông báo"
    >
      {[0, 1, 2, 3].map((key) => (
        <li key={key} className="notice">
          <div className="notice-body">
            <Skeleton className="size-10 rounded-full" />
            <span className="notice-text">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="mt-2 h-3 w-16" />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Hộp thông báo: mới nhất ở trên, cuộn tới cuối thì tải thêm. */
export function NotificationList() {
  const query = useInfiniteQuery({
    queryKey: listKey,
    queryFn: ({ pageParam, signal }) =>
      notificationClient.list(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last, _pages, current) =>
      last.nextCursor && last.nextCursor !== current
        ? last.nextCursor
        : undefined,
    refetchOnWindowFocus: 'always',
  });
  const unread = useUnreadCount();
  const mark = useMarkRead();
  const [marking, setMarking] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;

  const items = useMemo(() => {
    const seen = new Set<string>();
    const all: NotificationItem[] = [];
    for (const page of query.data?.pages ?? [])
      for (const item of page.items)
        if (!seen.has(item.id)) {
          seen.add(item.id);
          all.push(item);
        }
    return all;
  }, [query.data]);

  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage || isFetchingNextPage || isError) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void fetchNextPage();
      },
      { rootMargin: '480px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

  const hasUnread =
    (unread.data ?? 0) > 0 || items.some((item) => !item.readAt);

  return (
    <main className="page" aria-labelledby="notifications-title">
      <div className="page-bar">
        <h1 id="notifications-title" className="page-title">
          Thông báo
        </h1>
        {hasUnread && (
          <Button
            variant="ghost"
            size="sm"
            pending={marking}
            onClick={async () => {
              setMarking(true);
              await mark.all();
              setMarking(false);
            }}
          >
            Đánh dấu đã đọc hết
          </Button>
        )}
      </div>
      {query.isPending ? (
        <ListSkeleton />
      ) : query.isError && items.length === 0 ? (
        <ErrorState
          title="Chưa tải được thông báo"
          description="Kiểm tra kết nối rồi thử lại nhé."
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<BellIcon size={24} aria-hidden="true" />}
          title="Chưa có thông báo"
          description="Khi có người bình luận, thả cảm xúc hay theo dõi bạn, thông báo sẽ hiện ở đây."
        />
      ) : (
        <>
          <ul className="notice-list" aria-label="Danh sách thông báo">
            {items.map((item) => (
              <Row key={item.id} item={item} onOpen={mark.one} />
            ))}
          </ul>
          {isFetchingNextPage && <ListSkeleton />}
          {query.isFetchNextPageError && (
            <p className="list-retry" role="alert">
              Không tải thêm được.{' '}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void fetchNextPage()}
              >
                Thử lại
              </Button>
            </p>
          )}
          {hasNextPage &&
            !isFetchingNextPage &&
            !query.isFetchNextPageError && (
              <div ref={sentinel} className="list-more">
                <Button
                  variant="secondary"
                  onClick={() => void fetchNextPage()}
                >
                  Xem thêm
                </Button>
              </div>
            )}
        </>
      )}
    </main>
  );
}
