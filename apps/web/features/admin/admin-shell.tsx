'use client';

import {
  ArrowLeftIcon,
  ArrowsLeftRightIcon,
  ChartBarIcon,
  ClockCounterClockwiseIcon,
  FlagIcon,
  GraduationCapIcon,
  HeartbeatIcon,
  IdentificationBadgeIcon,
  ListBulletsIcon,
  ListIcon,
  MapTrifoldIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  UsersThreeIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AccountMenu,
  useAccount,
  useActingAccount,
  useAdminAccess,
} from '@/features/auth';
import type { AdminAccess } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { useLocalFixtures } from '@/shared/config/env';
import { Button, ErrorState } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { RouteSkeleton } from '@/shared/ui/route-skeleton';
import { ThemeSwitch } from '@/features/appearance';
import { categories } from './model/catalog';
import { queuesFor } from './moderation/model';

/**
 * Menu quản trị dựng theo quyền của tài khoản: admin hệ thống thấy mọi mục;
 * admin trường, mod, người quản lý nhóm hoặc trang chỉ thấy phần của mình.
 * Giao diện chỉ ẩn mục, server vẫn kiểm tra quyền ở từng endpoint (Plan 2 §8.11).
 */
type NavLink = {
  href: string;
  label: string;
  Icon?: Icon;
  /** Đánh dấu đang mở khi đường dẫn bắt đầu bằng tiền tố này. */
  match?: string;
  children?: NavLink[];
};
type NavGroup = { label?: string; links: NavLink[] };

function buildNavigation(access: AdminAccess): NavGroup[] {
  const groups: NavGroup[] = [];
  const top: NavLink[] = [];
  if (access.system)
    top.push({ href: '/admin', label: 'Tổng quan', Icon: ChartBarIcon });
  top.push({
    href: '/admin/manage',
    label: 'Quản lý của tôi',
    Icon: IdentificationBadgeIcon,
  });
  groups.push({ links: top });
  const queues = queuesFor(access);
  if (queues.length)
    groups.push({
      label: 'Kiểm duyệt',
      links: queues.map((queue) => ({
        href: queue.href,
        label: queue.name,
        Icon: FlagIcon,
        match: queue.href,
      })),
    });
  if (access.system)
    groups.push({
      label: 'Cài đặt hệ thống',
      links: [
        {
          href: '/admin/settings',
          label: 'Tất cả cài đặt',
          Icon: SlidersHorizontalIcon,
          match: '/admin/settings',
          children: categories.map(({ id, label }) => ({
            href: '/admin/settings/' + id,
            label,
          })),
        },
        {
          href: '/admin/history',
          label: 'Lịch sử thay đổi',
          Icon: ClockCounterClockwiseIcon,
        },
        {
          href: '/admin/transfer',
          label: 'Xuất và nhập',
          Icon: ArrowsLeftRightIcon,
        },
      ],
    });
  const schools: NavLink[] = access.schoolSettings.map((school) => ({
    href: '/admin/school/' + school.id + '/settings',
    label: school.name,
    Icon: GraduationCapIcon,
    match: '/admin/school/' + school.id,
  }));
  if (!schools.length && access.system)
    schools.push({
      href: '/admin/school',
      label: 'Cài đặt trường',
      Icon: GraduationCapIcon,
      match: '/admin/school',
    });
  if (schools.length) groups.push({ label: 'Cài đặt trường', links: schools });
  if (access.campus.length)
    groups.push({
      label: 'Quán và bản đồ',
      links: access.campus.map((school) => ({
        href: '/admin/school/' + school.id + '/places',
        label: school.name,
        Icon: MapTrifoldIcon,
      })),
    });
  if (access.groupSettings.length)
    groups.push({
      label: 'Cài đặt nhóm',
      links: access.groupSettings.map((group) => ({
        href: '/admin/group/' + group.id + '/settings',
        label: group.name,
        Icon: UsersThreeIcon,
        match: '/admin/group/' + group.id,
      })),
    });
  if (access.system) {
    groups.push({
      label: 'Nội dung và người dùng',
      links: [
        { href: '/admin/posts', label: 'Bài viết', Icon: ListBulletsIcon },
        { href: '/admin/users', label: 'Người dùng', Icon: UsersIcon },
      ],
    });
    groups.push({
      label: 'Hệ thống',
      links: [
        {
          href: '/admin/system',
          label: 'Tình trạng hệ thống',
          Icon: HeartbeatIcon,
        },
      ],
    });
  }
  return groups;
}

function isActive(link: NavLink, path: string) {
  return link.match
    ? path === link.match || path.startsWith(link.match + '/')
    : path === link.href;
}

function NavTree({ access, path }: { access: AdminAccess; path: string }) {
  return (
    <>
      {buildNavigation(access).map((group, index) => {
        const links = group.links;
        return (
          <div className="admin-nav-group" key={group.label ?? index}>
            {group.label && <p className="admin-nav-label">{group.label}</p>}
            <ul>
              {links.map((link) => {
                const active = isActive(link, path);
                const exact = path === link.href;
                const Icon = link.Icon;
                return (
                  <li key={link.href}>
                    <ProgressLink
                      className="admin-nav-link"
                      href={link.href}
                      aria-current={exact ? 'page' : undefined}
                      data-active={active ? true : undefined}
                    >
                      {Icon && (
                        <Icon
                          size={20}
                          weight={active ? 'fill' : 'regular'}
                          aria-hidden="true"
                        />
                      )}
                      {link.label}
                    </ProgressLink>
                    {link.children && (
                      <ul className="admin-nav-children">
                        {link.children.map((child) => (
                          <li key={child.href}>
                            <ProgressLink
                              className="admin-nav-link"
                              href={child.href}
                              aria-current={
                                path === child.href ? 'page' : undefined
                              }
                            >
                              {child.label}
                            </ProgressLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <ProgressLink className="admin-back" href="/feed">
        <ArrowLeftIcon size={20} aria-hidden="true" /> Về bảng tin
      </ProgressLink>
    </>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const account = useAccount();
  const { access, pending } = useAdminAccess();
  const { acting } = useActingAccount();
  const path = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const denied =
    account.status === 'ready'
      ? !pending && !access.any
      : account.status === 'error' &&
        account.cause instanceof P1Error &&
        [401, 403, 404].includes(account.cause.status);

  useEffect(() => {
    if (denied) router.replace('/feed');
  }, [denied, router]);
  useEffect(() => setMenuOpen(false), [path]);

  if (account.status === 'checking' || pending || denied)
    return <RouteSkeleton />;
  if (account.status === 'error')
    return (
      <ErrorState
        title="Chưa xác minh được quyền"
        description="Kiểm tra kết nối rồi thử lại."
        action={
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Thử lại
          </Button>
        }
      />
    );

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-brand-row">
          <button
            type="button"
            className="icon-control admin-menu-button"
            aria-label={menuOpen ? 'Đóng menu quản trị' : 'Mở menu quản trị'}
            aria-expanded={menuOpen}
            aria-controls="admin-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <XIcon size={22} aria-hidden="true" />
            ) : (
              <ListIcon size={22} aria-hidden="true" />
            )}
          </button>
          <ProgressLink className="admin-brand" href="/admin">
            <ShieldCheckIcon size={24} aria-hidden="true" /> Quản trị LTT CFS
          </ProgressLink>
        </div>
        <div className="admin-header-actions">
          {acting && (
            <ProgressLink
              className="acting-chip"
              href="/admin/manage"
              title="Bài viết mới sẽ đăng dưới tên trang này"
            >
              Đang đăng với tư cách <strong>{acting.name}</strong>
            </ProgressLink>
          )}
          <ThemeSwitch />
          <AccountMenu inAdmin />
        </div>
      </header>
      <nav
        id="admin-nav"
        className="admin-nav"
        aria-label="Quản trị hệ thống"
        data-open={menuOpen ? true : undefined}
      >
        <NavTree access={access} path={path} />
      </nav>
      <main className="admin-content">
        {useLocalFixtures && (
          <p className="fixture-banner">Bạn đang dùng dữ liệu thử.</p>
        )}
        {children}
      </main>
    </div>
  );
}
