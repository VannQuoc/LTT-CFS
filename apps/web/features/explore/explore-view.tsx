'use client';

import {
  CalendarBlankIcon,
  BookmarkSimpleIcon,
  CaretRightIcon,
  ChalkboardTeacherIcon,
  ForkKnifeIcon,
  HashIcon,
  ListBulletsIcon,
  MagnifyingGlassIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { p1Client } from '@/features/auth';
import { useMyProfile } from '@/features/profile';
import { Skeleton } from '@/shared/ui';

type Tile = { href: string; label: string; hint: string; icon: Icon };

const groups: { title: string; icon: Icon; tiles: Tile[] }[] = [
  {
    title: 'Học tập',
    icon: ChalkboardTeacherIcon,
    tiles: [
      {
        href: '/timetable',
        label: 'Thời khoá biểu',
        hint: 'Tiết tiếp theo và lịch cả tuần',
        icon: CalendarBlankIcon,
      },
      {
        href: '/teachers',
        label: 'Đánh giá thầy cô',
        hint: 'Cách dạy, cách chấm, có thể ẩn danh',
        icon: ChalkboardTeacherIcon,
      },
    ],
  },
  {
    title: 'Ăn uống & quanh trường',
    icon: ForkKnifeIcon,
    tiles: [
      {
        href: '/food',
        label: 'Ăn gì quanh trường',
        hint: 'Quán, giá, giờ mở cửa',
        icon: ForkKnifeIcon,
      },
    ],
  },
  {
    title: 'Của bạn',
    icon: ListBulletsIcon,
    tiles: [
      {
        href: '/lists',
        label: 'Danh sách của tôi',
        hint: 'Thầy cô, quán, ghim đã lưu',
        icon: ListBulletsIcon,
      },
      {
        href: '/saved',
        label: 'Đã lưu',
        hint: 'Bài bạn muốn đọc lại',
        icon: BookmarkSimpleIcon,
      },
    ],
  },
];

/**
 * Khám phá: lối vào tiện ích của trường (navigation.md §1). TKB, lưu bút…
 * thêm vào lưới khi màn tương ứng có trong app.
 */
export function ExploreView() {
  const profile = useMyProfile();
  const schoolId = profile.data?.schoolId ?? null;
  const trending = useQuery({
    queryKey: ['hashtags', 'trending', schoolId],
    queryFn: ({ signal }) => p1Client.trendingHashtags(schoolId!, signal),
    enabled: schoolId !== null,
    staleTime: 5 * 60_000,
  });

  return (
    <main className="page" aria-labelledby="explore-title">
      <div className="page-bar">
        <h1 id="explore-title" className="page-title">
          Khám phá
        </h1>
      </div>
      <Link href="/search" className="search-entry">
        <MagnifyingGlassIcon size={20} aria-hidden="true" />
        <span>Tìm bài, bạn bè, quán, thầy cô…</span>
      </Link>
      {groups.map((group) => (
        <section key={group.title} className="explore-group">
          <h2 className="explore-group-title">
            <group.icon size={18} aria-hidden="true" />
            {group.title}
          </h2>
          <ul className="tile-grid">
            {group.tiles.map(({ href, label, hint, icon: TileIcon }) => (
              <li key={href}>
                <Link href={href} className="tile">
                  <span className="shortcut-icon">
                    <TileIcon size={22} aria-hidden="true" />
                  </span>
                  <span className="tile-text">
                    <strong>{label}</strong>
                    <span>{hint}</span>
                  </span>
                  <CaretRightIcon
                    size={18}
                    className="tile-chev"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <h2 className="explore-group-title">
        <HashIcon size={18} aria-hidden="true" />
        Hashtag tuần này
      </h2>
      {schoolId === null ? (
        <p className="aside-muted">
          Khai báo trường trong{' '}
          <Link href="/settings/profile" className="rich-link">
            hồ sơ
          </Link>{' '}
          để xem hashtag của trường.
        </p>
      ) : trending.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : trending.isError ? (
        <p className="aside-muted">
          Chưa tải được hashtag. Bạn có thể chưa vào nhóm trường.
        </p>
      ) : trending.data.length === 0 ? (
        <p className="aside-muted">Tuần này chưa có hashtag nào nổi bật.</p>
      ) : (
        <ol className="chip-list">
          {trending.data.map((tag) => (
            <li key={tag.key}>
              <Link
                href={'/tag/' + encodeURIComponent(tag.key)}
                className="chip"
              >
                <HashIcon size={16} aria-hidden="true" />
                {tag.display}
                <span className="chip-count">{tag.count}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
