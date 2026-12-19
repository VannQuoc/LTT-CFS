'use client';

import { ArrowSquareOutIcon, MegaphoneSimpleIcon } from '@phosphor-icons/react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { campusClient } from '@/features/auth';
import type { NewsItem } from '@/shared/api/campus-client';
import { P1Error } from '@/shared/api/p1-client';
import { relativeTime } from '@/shared/lib/time';
import { Button, EmptyState, Skeleton } from '@/shared/ui';
import { CampusError, useSchoolId } from './use-school';

export const schoolNewsKey = (schoolId: string) =>
  ['campus', schoolId, 'news'] as const;

/**
 * Tin trường theo trang. Trả `available: false` khi trường chưa mở tin trường (404)
 * hoặc người xem chưa có trường, để bảng tin ẩn hẳn tab này.
 */
export function useSchoolNews() {
  const { schoolId } = useSchoolId();
  const query = useInfiniteQuery({
    queryKey: schoolNewsKey(schoolId ?? ''),
    queryFn: ({ pageParam, signal }) =>
      campusClient.news(schoolId!, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.items.at(-1)?.id,
    enabled: schoolId !== null,
    staleTime: 5 * 60_000,
    retry: (count, error) =>
      !(error instanceof P1Error && error.status === 404) && count < 2,
  });
  const closed =
    schoolId === null ||
    (query.error instanceof P1Error && query.error.status === 404);
  return { query, available: !closed && !query.isPending };
}

function NewsCard({ item }: { item: NewsItem }) {
  return (
    <article className="news-card">
      <header className="news-card-head">
        <span className="news-card-mark" aria-hidden="true">
          <MegaphoneSimpleIcon size={18} weight="fill" />
        </span>
        <span className="news-card-who">
          <strong>{item.source}</strong>
          <time dateTime={item.publishedAt}>
            {relativeTime(item.publishedAt)}
          </time>
        </span>
      </header>
      <h2 className="news-card-title">{item.title}</h2>
      {item.summary && <p className="news-card-body">{item.summary}</p>}
      {item.url && (
        <a
          href={item.url}
          className="news-card-link"
          target="_blank"
          rel="noopener noreferrer"
        >
          Đọc trên trang trường
          <ArrowSquareOutIcon size={16} aria-hidden="true" />
        </a>
      )}
    </article>
  );
}

/** Tab "Tin trường" của bảng tin: thông báo chính thức của trường, mới nhất trước. */
export function SchoolNews() {
  const { query } = useSchoolNews();
  if (query.isPending)
    return (
      <div className="post-list">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-36 w-full" />
      </div>
    );
  if (query.isError)
    return (
      <CampusError
        error={query.error}
        onRetry={() => void query.refetch()}
        missing="Tin trường chưa mở"
      />
    );
  const items = query.data.pages.flatMap((page) => page.items);
  if (items.length === 0)
    return (
      <EmptyState
        title="Chưa có tin trường"
        description="Thông báo của trường sẽ hiện ở đây khi có."
      />
    );
  const last = query.data.pages.at(-1)?.items.length ?? 0;
  return (
    <section className="post-list" aria-label="Tin trường">
      {items.map((item) => (
        <NewsCard key={item.id} item={item} />
      ))}
      {last > 0 && query.hasNextPage && (
        <Button
          variant="secondary"
          pending={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Xem tin cũ hơn
        </Button>
      )}
    </section>
  );
}
