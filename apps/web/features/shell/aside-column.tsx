'use client';

import { BookmarkSimpleIcon, HashIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { p1Client } from '@/features/auth';
import { useMyProfile } from '@/features/profile';

/** Cột phải từ 1280 px: hashtag thịnh hành của trường và lối tắt. */
export function AsideColumn() {
  const profile = useMyProfile();
  const schoolId = profile.data?.schoolId ?? null;
  const trending = useQuery({
    queryKey: ['hashtags', 'trending', schoolId],
    queryFn: ({ signal }) => p1Client.trendingHashtags(schoolId!, signal),
    enabled: schoolId !== null,
    staleTime: 5 * 60_000,
  });
  const tags = trending.data ?? [];

  return (
    <aside className="app-aside" aria-label="Gợi ý">
      <section className="aside-card" aria-labelledby="aside-trending">
        <h2 id="aside-trending">Đang được nhắc tới</h2>
        {tags.length > 0 ? (
          <ol className="trend-list">
            {tags.slice(0, 6).map((tag) => (
              <li key={tag.key}>
                <Link href={'/tag/' + encodeURIComponent(tag.key)}>
                  <HashIcon size={16} aria-hidden="true" />
                  <span>{tag.display}</span>
                  <span className="trend-count">{tag.count} bài</span>
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="aside-muted">
            {schoolId === null
              ? 'Chọn trường trong hồ sơ để xem hashtag của trường.'
              : trending.isPending
                ? 'Đang tải…'
                : 'Tuần này chưa có hashtag nào nổi bật.'}
          </p>
        )}
      </section>
      <nav className="aside-card" aria-label="Lối tắt">
        <Link href="/saved" className="aside-link">
          <BookmarkSimpleIcon size={20} aria-hidden="true" /> Bài đã lưu
        </Link>
      </nav>
    </aside>
  );
}
