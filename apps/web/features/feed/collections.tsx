'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { p1Client } from '@/features/auth';
import { savedPostsKey } from '@/features/engagement';
import { Button } from '@/shared/ui';
import { PostList } from './post-list';

function BackBar({ title, id }: { title: string; id: string }) {
  const router = useRouter();
  return (
    <div className="page-bar">
      <button
        type="button"
        className="icon-control"
        aria-label="Quay lại"
        onClick={() =>
          window.history.length > 1 ? router.back() : router.push('/explore')
        }
      >
        <ArrowLeftIcon size={22} aria-hidden="true" />
      </button>
      <h1 id={id} className="page-bar-title">
        {title}
      </h1>
    </div>
  );
}

/** Bài đã lưu, mới lưu trước. Bài mất quyền đọc tự biến mất khỏi danh sách. */
export function SavedPosts() {
  return (
    <main className="page" aria-labelledby="saved-title">
      <BackBar title="Đã lưu" id="saved-title" />
      <p className="page-hint">Chỉ mình bạn thấy danh sách này.</p>
      <PostList
        queryKey={savedPostsKey}
        fetchPage={p1Client.savedPosts}
        label="Bài đã lưu"
        empty={{
          title: 'Chưa lưu bài nào',
          description: 'Bấm biểu tượng dấu trang dưới một bài để đọc lại sau.',
          action: (
            <Button asChild variant="secondary">
              <Link href="/feed">Về trang chủ</Link>
            </Button>
          ),
        }}
      />
    </main>
  );
}

export function HashtagFeed({ tag }: { tag: string }) {
  return (
    <main className="page" aria-labelledby="tag-title">
      <BackBar title={'#' + tag} id="tag-title" />
      <PostList
        queryKey={['posts', 'tag', tag]}
        fetchPage={(cursor, signal) =>
          p1Client.hashtagPosts(tag, cursor, signal)
        }
        label={'Bài có #' + tag}
        empty={{
          title: 'Chưa có bài nào với hashtag này',
          description: 'Viết bài kèm #' + tag + ' để mở đầu chủ đề.',
        }}
      />
    </main>
  );
}
