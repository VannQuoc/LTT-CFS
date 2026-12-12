'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { p1Client } from '@/features/auth';
import { FeedItem, noteColors, PostSkeleton } from '@/features/feed';
import { P1Error } from '@/shared/api/p1-client';
import { Button, EmptyState, ErrorState } from '@/shared/ui';
import { Comments } from './comments';

export function PostThread({ id }: { id: string }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ['post', id],
    queryFn: ({ signal }) => p1Client.post(id, signal),
  });

  return (
    <main className="page" aria-labelledby="thread-title">
      <div className="page-bar">
        <button
          type="button"
          className="icon-control"
          aria-label="Quay lại"
          onClick={() =>
            window.history.length > 1 ? router.back() : router.push('/feed')
          }
        >
          <ArrowLeftIcon size={22} aria-hidden="true" />
        </button>
        <h1 id="thread-title" className="page-bar-title">
          {query.data?.anonymous ? 'Confession' : 'Bài viết'}
        </h1>
      </div>
      {query.isPending && <PostSkeleton />}
      {query.isError &&
        (query.error instanceof P1Error && query.error.status === 404 ? (
          <EmptyState
            title="Không tìm thấy bài này"
            description="Bài có thể đã bị xoá, hoặc bạn không thuộc nhóm được xem bài."
            action={
              <Button variant="secondary" onClick={() => router.push('/feed')}>
                Về trang chủ
              </Button>
            }
          />
        ) : (
          <ErrorState
            title="Chưa tải được bài"
            description="Kiểm tra kết nối rồi thử lại nhé."
            action={
              <Button variant="secondary" onClick={() => void query.refetch()}>
                Thử lại
              </Button>
            }
          />
        ))}
      {query.data && (
        <>
          <FeedItem
            item={query.data}
            colorIndex={noteColors([query.data]).get(query.data.id) ?? 0}
            clamp={false}
            showComments={false}
          />
          <Comments post={query.data} />
        </>
      )}
    </main>
  );
}
