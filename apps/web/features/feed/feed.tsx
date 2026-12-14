'use client';

import { PencilSimpleLineIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { p1Client } from '@/features/auth';
import type { PostItem } from '@/shared/api/p1-client';
import { StoryStrip } from '@/features/stories';
import { Button } from '@/shared/ui';
import { PostList } from './post-list';

const tabs = [
  { id: 'for-you', label: 'Dành cho bạn' },
  { id: 'confessions', label: 'Confession' },
] as const;
type Tab = (typeof tabs)[number]['id'];

const onlyConfessions = (item: PostItem) => item.anonymous;

export function Feed() {
  const params = useSearchParams();
  const tab: Tab =
    params.get('tab') === 'confessions' ? 'confessions' : 'for-you';

  return (
    <main className="page" aria-labelledby="feed-title">
      <h1 id="feed-title" className="sr-only">
        Trang chủ
      </h1>
      <StoryStrip />
      <Link href="/compose?type=confession" className="note-prompt">
        <span>Có điều gì muốn nói mà chưa dám?</span>
        <PencilSimpleLineIcon size={20} aria-hidden="true" />
      </Link>
      <nav className="tabs" aria-label="Lọc bảng tin">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={item.id === 'for-you' ? '/feed' : '/feed?tab=' + item.id}
            className="tab"
            aria-current={tab === item.id ? 'page' : undefined}
            scroll={false}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <PostList
        queryKey={['posts', 'feed']}
        fetchPage={p1Client.feed}
        label={tab === 'confessions' ? 'Confession' : 'Bài viết mới'}
        filter={tab === 'confessions' ? onlyConfessions : undefined}
        empty={
          tab === 'confessions'
            ? {
                title: 'Chưa có confession nào',
                description: 'Gửi confession đầu tiên, tên bạn sẽ được ẩn.',
                action: (
                  <Button asChild variant="secondary">
                    <Link href="/compose?type=confession">Viết confession</Link>
                  </Button>
                ),
              }
            : {
                title: 'Bảng tin chưa có bài viết',
                description: 'Bắt đầu câu chuyện bằng nút + ở thanh dưới.',
                action: (
                  <Button asChild variant="secondary">
                    <Link href="/compose">Viết bài</Link>
                  </Button>
                ),
              }
        }
      />
    </main>
  );
}
