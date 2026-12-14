'use client';

import {
  ArchiveIcon,
  BellSlashIcon,
  ChatCircleDotsIcon,
  TrayIcon,
  UsersThreeIcon,
} from '@phosphor-icons/react';
import { useInfiniteQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo } from 'react';
import { messagingClient } from '@/features/auth';
import { useMediaImage } from '@/features/media';
import { useRealtimeStatus } from '@/features/realtime';
import type { Conversation } from '@/shared/api/messaging-client';
import { P1Error } from '@/shared/api/p1-client';
import { fullTime, relativeTime } from '@/shared/lib/time';
import { Avatar, Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { conversationName, conversationStatus, isMuted, pollMs } from './model';

type Tab = 'chats' | 'requests' | 'archived';
const tabs: { id: Tab; label: string }[] = [
  { id: 'chats', label: 'Đoạn chat' },
  { id: 'requests', label: 'Tin nhắn chờ' },
  { id: 'archived', label: 'Lưu trữ' },
];

export const conversationsKey = ['messaging', 'conversations'] as const;

export function ConversationAvatar({
  conversation,
  size = 'md',
}: {
  conversation: Conversation;
  size?: 'md' | 'lg';
}) {
  if (conversation.type === 'group')
    return (
      <span className="chat-group-avatar" data-size={size} aria-hidden="true">
        <UsersThreeIcon size={size === 'lg' ? 28 : 22} />
      </span>
    );
  return <PeerAvatar conversation={conversation} size={size} />;
}

function PeerAvatar({
  conversation,
  size,
}: {
  conversation: Conversation;
  size: 'md' | 'lg';
}) {
  const src = useMediaImage(conversation.peer?.avatarMediaId, 320);
  return <Avatar size={size} name={conversationName(conversation)} src={src} />;
}

function Row({ item }: { item: Conversation }) {
  const name = conversationName(item);
  const unread = item.unread > 0 && item.state === 'active';
  return (
    <li>
      <ProgressLink
        href={'/messages/' + encodeURIComponent(item.id)}
        className="chat-row"
        data-unread={unread || undefined}
      >
        <ConversationAvatar conversation={item} />
        <span className="chat-row-text">
          <span className="chat-row-name">
            {name}
            {isMuted(item) && (
              <BellSlashIcon size={14} aria-label="Đã tắt tiếng" />
            )}
          </span>
          <span className="chat-row-status">{conversationStatus(item)}</span>
        </span>
        <span className="chat-row-meta">
          <time dateTime={item.updatedAt} title={fullTime(item.updatedAt)}>
            {relativeTime(item.updatedAt)}
          </time>
          {unread && (
            <span className="chat-unread">
              <span className="sr-only">Chưa đọc: </span>
              {item.unread > 99 ? '99+' : item.unread}
            </span>
          )}
        </span>
      </ProgressLink>
    </li>
  );
}

function ListSkeleton() {
  return (
    <ul className="chat-list" aria-busy="true" aria-label="Đang tải">
      {[0, 1, 2, 3].map((key) => (
        <li key={key} className="chat-row">
          <Skeleton className="size-10 rounded-full" />
          <span className="chat-row-text">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-2 h-3 w-24" />
          </span>
        </li>
      ))}
    </ul>
  );
}

const empties: Record<Tab, { title: string; description: string }> = {
  chats: {
    title: 'Chưa có đoạn chat nào',
    description:
      'Vào trang cá nhân của một người và bấm Nhắn tin để bắt đầu trò chuyện.',
  },
  requests: {
    title: 'Không có tin nhắn chờ',
    description:
      'Người chưa là bạn bè nhắn cho bạn sẽ hiện ở đây. Bạn chọn nhận hay không.',
  },
  archived: {
    title: 'Chưa lưu trữ đoạn chat nào',
    description: 'Lưu trữ để cất đoạn chat khỏi danh sách mà không xoá.',
  },
};

/** Hộp thư: đoạn chat, tin nhắn chờ (yêu cầu từ người lạ), lưu trữ. */
export function Inbox() {
  const params = useSearchParams();
  const tab: Tab =
    params.get('tab') === 'requests'
      ? 'requests'
      : params.get('tab') === 'archived'
        ? 'archived'
        : 'chats';
  const archived = tab === 'archived';
  const live = useRealtimeStatus() === 'live';
  const query = useInfiniteQuery({
    queryKey: [...conversationsKey, archived ? 'archived' : 'current'],
    queryFn: ({ pageParam, signal }) =>
      messagingClient.conversations({ archived, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last, _pages, current) =>
      last.nextCursor && last.nextCursor !== current
        ? last.nextCursor
        : undefined,
    // Realtime báo thay đổi thì làm mới; mất kết nối thì hỏi định kỳ.
    refetchInterval: live ? false : pollMs.inbox,
    refetchOnWindowFocus: 'always',
  });

  const all = useMemo(() => {
    const seen = new Set<string>();
    const list: Conversation[] = [];
    for (const page of query.data?.pages ?? [])
      for (const item of page.items)
        if (!seen.has(item.id)) {
          seen.add(item.id);
          list.push(item);
        }
    return list;
  }, [query.data]);
  const requests = all.filter((item) => item.state === 'incoming');
  const items =
    tab === 'requests'
      ? requests
      : archived
        ? all
        : all.filter((item) => item.state !== 'incoming');
  const empty = empties[tab];

  return (
    <main className="page" aria-labelledby="messages-title">
      <div className="page-bar">
        <h1 id="messages-title" className="page-title">
          Tin nhắn
        </h1>
      </div>
      <nav className="tabs" aria-label="Lọc tin nhắn">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={
              item.id === 'chats' ? '/messages' : '/messages?tab=' + item.id
            }
            className="tab"
            aria-current={tab === item.id ? 'page' : undefined}
            scroll={false}
          >
            {item.label}
            {item.id === 'requests' && requests.length > 0 && (
              <span className="tab-count">{requests.length}</span>
            )}
          </Link>
        ))}
      </nav>
      {query.isPending ? (
        <ListSkeleton />
      ) : query.isError && all.length === 0 ? (
        query.error instanceof P1Error && query.error.status === 404 ? (
          <EmptyState
            icon={<ChatCircleDotsIcon size={24} aria-hidden="true" />}
            title="Tin nhắn chưa mở"
            description="Máy chủ chưa bật tính năng nhắn tin. Trong lúc chờ, bạn bình luận dưới bài nhé."
          />
        ) : (
          <ErrorState
            title="Chưa tải được tin nhắn"
            description="Kiểm tra kết nối rồi thử lại nhé."
            action={
              <Button variant="secondary" onClick={() => void query.refetch()}>
                Thử lại
              </Button>
            }
          />
        )
      ) : items.length === 0 ? (
        <EmptyState
          icon={
            tab === 'archived' ? (
              <ArchiveIcon size={24} aria-hidden="true" />
            ) : tab === 'requests' ? (
              <TrayIcon size={24} aria-hidden="true" />
            ) : (
              <ChatCircleDotsIcon size={24} aria-hidden="true" />
            )
          }
          {...empty}
        />
      ) : (
        <>
          {tab === 'requests' && (
            <p className="page-hint">
              Người gửi không biết bạn đã đọc cho tới khi bạn nhận tin.
            </p>
          )}
          <ul
            className="chat-list"
            aria-label={tabs.find((item) => item.id === tab)!.label}
          >
            {items.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </ul>
          {query.hasNextPage && (
            <div className="list-more">
              <Button
                variant="secondary"
                pending={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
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
