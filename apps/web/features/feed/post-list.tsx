'use client';

import { ChatsCircleIcon } from '@phosphor-icons/react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData, QueryKey } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import type { Page, PostItem } from '@/shared/api/p1-client';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { FeedItem } from './feed-item';
import { noteColors } from './note-colors';

type Fetch = (
  cursor: string | undefined,
  signal: AbortSignal,
) => Promise<Page<PostItem>>;

export function PostSkeleton() {
  return (
    <div className="post-skeleton" aria-hidden="true">
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <div className="flex w-full flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </div>
    </div>
  );
}

export function PostList({
  queryKey,
  fetchPage,
  label,
  filter,
  empty,
}: {
  queryKey: QueryKey;
  fetchPage: Fetch;
  label: string;
  filter?: (item: PostItem) => boolean;
  empty: { title: string; description?: string; action?: ReactNode };
}) {
  const client = useQueryClient();
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => fetchPage(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last, _pages, current) =>
      last.nextCursor && last.nextCursor !== current
        ? last.nextCursor
        : undefined,
  });
  const [confirm, setConfirm] = useState<PostItem>();
  const sentinel = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;

  const items = useMemo(() => {
    const seen = new Set<string>();
    const all: PostItem[] = [];
    for (const page of query.data?.pages ?? [])
      for (const item of page.items)
        if (!seen.has(item.id)) {
          seen.add(item.id);
          all.push(item);
        }
    return filter ? all.filter(filter) : all;
  }, [query.data, filter]);
  const colors = useMemo(() => noteColors(items), [items]);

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

  function dropFromCache(id: string) {
    client.setQueriesData<InfiniteData<Page<PostItem>>>(
      { queryKey: ['posts'] },
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.filter((item) => item.id !== id),
          })),
        },
    );
  }

  async function remove(item: PostItem) {
    setConfirm(undefined);
    const snapshot = client.getQueriesData({ queryKey: ['posts'] });
    dropFromCache(item.id);
    try {
      await p1Client.deletePost(item.id);
      toast(item.anonymous ? 'Đã xoá confession.' : 'Đã xoá bài viết.');
    } catch (cause) {
      if (cause instanceof P1Error && cause.status === 404) {
        toast('Bài này đã được gỡ trước đó.');
        return;
      }
      for (const [key, data] of snapshot) client.setQueryData(key, data);
      toast.error('Chưa xoá được, bạn thử lại nhé.');
    }
  }

  if (query.isPending)
    return (
      <div className="post-list" aria-busy="true" aria-label={label}>
        <PostSkeleton />
        <PostSkeleton />
        <PostSkeleton />
      </div>
    );

  if (query.isError && items.length === 0)
    return (
      <ErrorState
        title="Chưa tải được bài viết"
        description={
          query.error instanceof P1Error && query.error.status === 403
            ? 'Bạn chưa có quyền xem mục này.'
            : 'Kiểm tra kết nối rồi thử lại nhé.'
        }
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );

  return (
    <section
      className="post-list"
      aria-label={label}
      aria-busy={isFetchingNextPage}
    >
      {items.map((item) => (
        <FeedItem
          key={item.id}
          item={item}
          colorIndex={colors.get(item.id) ?? 0}
          onDelete={setConfirm}
        />
      ))}
      {items.length === 0 && !hasNextPage && (
        <EmptyState
          icon={<ChatsCircleIcon size={24} aria-hidden="true" />}
          {...empty}
        />
      )}
      {isFetchingNextPage && (
        <>
          <PostSkeleton />
          <PostSkeleton />
        </>
      )}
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
      {hasNextPage && !isFetchingNextPage && !query.isFetchNextPageError && (
        <div ref={sentinel} className="list-more">
          <Button variant="secondary" onClick={() => void fetchNextPage()}>
            Xem thêm
          </Button>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm.anonymous ? 'Xoá confession này?' : 'Xoá bài viết này?'
          }
          description="Bài sẽ biến mất khỏi bảng tin. Bạn không thể hoàn tác."
          confirmLabel={confirm.anonymous ? 'Xoá confession' : 'Xoá bài'}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => void remove(confirm)}
        />
      )}
    </section>
  );
}
