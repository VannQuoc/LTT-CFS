'use client';

import { HashIcon, PencilSimpleLineIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { p1Client } from '@/features/auth';
import { NextLessonBar, SchoolNews, useSchoolNews } from '@/features/campus';
import type { PostItem } from '@/shared/api/p1-client';
import { useMyProfile } from '@/features/profile';
import { StoryStrip } from '@/features/stories';
import { Button } from '@/shared/ui';
import { PostList } from './post-list';

const tabs = [
  { id: 'for-you', label: 'Dành cho bạn' },
  { id: 'following', label: 'Đang theo dõi' },
  { id: 'confessions', label: 'Confession' },
  { id: 'news', label: 'Tin trường' },
] as const;
type Tab = (typeof tabs)[number]['id'];

const onlyConfessions = (item: PostItem) => item.anonymous;

/**
 * Hashtag đang được nhắc trong trường, cuộn ngang dưới story. Chỉ hiện khi chưa có
 * cột phải (dưới 1280 px); cột phải đã có cùng danh sách.
 */
function TrendingStrip() {
  const profile = useMyProfile();
  const schoolId = profile.data?.schoolId ?? null;
  const trending = useQuery({
    queryKey: ['hashtags', 'trending', schoolId],
    queryFn: ({ signal }) => p1Client.trendingHashtags(schoolId!, signal),
    enabled: schoolId !== null,
    staleTime: 5 * 60_000,
  });
  const tags = trending.data ?? [];
  if (tags.length === 0) return null;
  return (
    <nav className="trend-strip" aria-label="Đang được nhắc tới">
      <span className="trend-strip-label">Đang được nhắc</span>
      <ol>
        {tags.slice(0, 8).map((tag) => (
          <li key={tag.key}>
            <Link href={'/tag/' + encodeURIComponent(tag.key)} className="chip">
              <HashIcon size={14} aria-hidden="true" />
              {tag.display}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Feed() {
  const params = useSearchParams();
  const news = useSchoolNews();
  const asked = tabs.find((item) => item.id === params.get('tab'))?.id;
  // Tab Tin trường chỉ có khi trường đã mở tin trường.
  const shown = tabs.filter((item) => item.id !== 'news' || news.available);
  const tab: Tab = shown.some((item) => item.id === asked) ? asked! : 'for-you';

  return (
    <main className="page" aria-labelledby="feed-title">
      <h1 id="feed-title" className="sr-only">
        Trang chủ
      </h1>
      <StoryStrip />
      <TrendingStrip />
      <NextLessonBar />
      <nav className="tabs" aria-label="Lọc bảng tin">
        {shown.map((item) => (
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
      {tab === 'confessions' && (
        <Link href="/compose?type=confession" className="note-prompt">
          <span className="note-tape" aria-hidden="true" />
          <span>Có điều gì muốn nói mà chưa dám?</span>
          <PencilSimpleLineIcon size={22} aria-hidden="true" />
        </Link>
      )}
      {tab === 'news' ? (
        <SchoolNews />
      ) : tab === 'following' ? (
        <PostList
          key="following"
          queryKey={['posts', 'feed', 'following']}
          fetchPage={p1Client.followingFeed}
          label="Bài của người bạn theo dõi"
          empty={{
            title: 'Chưa có bài từ người bạn theo dõi',
            description:
              'Theo dõi bạn bè hoặc trang của lớp, câu lạc bộ để thấy bài của họ ở đây. Confession không hiện ở tab này.',
            action: (
              <Button asChild variant="secondary">
                <Link href="/search">Tìm bạn bè</Link>
              </Button>
            ),
          }}
        />
      ) : (
        <PostList
          key="feed"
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
                      <Link href="/compose?type=confession">
                        Viết confession
                      </Link>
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
      )}
    </main>
  );
}
