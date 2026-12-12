'use client';

import {
  ArrowLeftIcon,
  ArrowsLeftRightIcon,
  ChartBarIcon,
  ClockCounterClockwiseIcon,
  GraduationCapIcon,
  HeartbeatIcon,
  ListBulletsIcon,
  ListIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  UsersIcon,
  XIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AccountMenu, canOpenAdmin, useAccount } from '@/features/auth';
import type { Account } from '@/shared/api/p1-client';
import { P1Error } from '@/shared/api/p1-client';
import { useLocalFixtures } from '@/shared/config/env';
import { Button, ErrorState } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { RouteSkeleton } from '@/shared/ui/route-skeleton';
import { ThemeSwitch } from '@/features/appearance';
import { categories } from './model/catalog';

/**
 * Menu quản trị khai báo quyền cho từng mục; menu tự lọc theo tài khoản.
 * Giao diện chỉ ẩn mục, server vẫn kiểm tra quyền ở từng endpoint (Plan 2 §8.11).
 * Khi backend trả thêm vai mod, admin trường, chỉ cần thêm điều kiện ở `allowed`.
 */
type NavLink = {
  href: string;
  label: string;
  Icon?: Icon;
  /** Đánh dấu đang mở khi đường dẫn bắt đầu bằng tiền tố này. */
  match?: string;
  allowed: (account: Account) => boolean;
  children?: NavLink[];
};
type NavGroup = { label?: string; links: NavLink[] };

const systemAdmin = (account: Account) => account.systemAdmin === true;

const navigation: NavGroup[] = [
  {
    links: [
      {
        href: '/admin',
        label: 'Tổng quan',
        Icon: ChartBarIcon,
        allowed: systemAdmin,
      },
    ],
  },
  {
    label: 'Cài đặt hệ thống',
    links: [
      {
        href: '/admin/settings',
        label: 'Tất cả cài đặt',
        Icon: SlidersHorizontalIcon,
        match: '/admin/settings',
        allowed: systemAdmin,
        children: categories.map(({ id, label }) => ({
          href: '/admin/settings/' + id,
          label,
          allowed: systemAdmin,
        })),
      },
      {
        href: '/admin/history',
        label: 'Lịch sử thay đổi',
        Icon: ClockCounterClockwiseIcon,
        allowed: systemAdmin,
      },
      {
        href: '/admin/transfer',
        label: 'Xuất và nhập',
        Icon: ArrowsLeftRightIcon,
        allowed: systemAdmin,
      },
    ],
  },
  {
    label: 'Trường',
    links: [
      {
        href: '/admin/school',
        label: 'Cài đặt trường',
        Icon: GraduationCapIcon,
        match: '/admin/school',
        allowed: systemAdmin,
      },
    ],
  },
  {
    label: 'Nội dung và người dùng',
    links: [
      {
        href: '/admin/posts',
        label: 'Bài viết',
        Icon: ListBulletsIcon,
        allowed: systemAdmin,
      },
      {
        href: '/admin/users',
        label: 'Người dùng',
        Icon: UsersIcon,
        allowed: systemAdmin,
      },
    ],
  },
  {
    label: 'Hệ thống',
    links: [
      {
        href: '/admin/system',
        label: 'Tình trạng hệ thống',
        Icon: HeartbeatIcon,
        allowed: systemAdmin,
      },
    ],
  },
];

function isActive(link: NavLink, path: string) {
  return link.match
    ? path === link.match || path.startsWith(link.match + '/')
    : path === link.href;
}

function NavTree({ account, path }: { account: Account; path: string }) {
  return (
    <>
      {navigation.map((group, index) => {
        const links = group.links.filter((link) => link.allowed(account));
        if (!links.length) return null;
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
                        {link.children
                          .filter((child) => child.allowed(account))
                          .map((child) => (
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
  const path = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const denied =
    account.status === 'ready'
      ? !canOpenAdmin(account.account)
      : account.status === 'error' &&
        account.cause instanceof P1Error &&
        [401, 403, 404].includes(account.cause.status);

  useEffect(() => {
    if (denied) router.replace('/feed');
  }, [denied, router]);
  useEffect(() => setMenuOpen(false), [path]);

  if (account.status === 'checking' || denied) return <RouteSkeleton />;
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
        <NavTree account={account.account} path={path} />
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
