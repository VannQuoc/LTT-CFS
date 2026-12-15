'use client';

import {
  ChatCircleDotsIcon,
  CompassIcon,
  HouseIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAccount } from '@/features/auth';
import { NotificationBell } from '@/features/notifications';
import { useLocalFixtures } from '@/shared/config/env';
import { Avatar } from '@/shared/ui';
import { BrandLink } from '@/shared/ui/brand';
import { ProgressLink } from '@/shared/ui/progress-link';
import { AsideColumn } from './aside-column';
import { CreateSheet } from './create-sheet';

type NavItem = { href: string; label: string; icon: Icon; match: string[] };

const leading: NavItem[] = [
  { href: '/feed', label: 'Trang chủ', icon: HouseIcon, match: ['/feed'] },
  {
    href: '/explore',
    label: 'Khám phá',
    icon: CompassIcon,
    match: ['/explore', '/tag', '/search'],
  },
];
const trailing: NavItem[] = [
  {
    href: '/messages',
    label: 'Tin nhắn',
    icon: ChatCircleDotsIcon,
    match: ['/messages'],
  },
];
const meMatch = ['/me', '/u/', '/saved', '/settings'];

/** Tab gốc có tên trên thanh đầu thay cho wordmark, như các màn của bản mẫu cfs. */
const topbarTitles: Record<string, string> = {
  '/me': 'Tôi',
  '/messages': 'Tin nhắn',
  '/notifications': 'Thông báo',
};

function isActive(pathname: string, match: string[]) {
  return match.some(
    (prefix) =>
      pathname === prefix ||
      pathname.startsWith(prefix.endsWith('/') ? prefix : prefix + '/'),
  );
}

function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const active = isActive(pathname, item.match);
  const IconComponent = item.icon;
  return (
    <ProgressLink
      href={item.href}
      className="nav-link"
      aria-current={active ? 'page' : undefined}
    >
      <IconComponent
        size={24}
        weight={active ? 'fill' : 'regular'}
        aria-hidden="true"
      />
      <span className="nav-label">{item.label}</span>
    </ProgressLink>
  );
}

/**
 * Khung app hướng `cfs` (docs/frontend/navigation.md §1): 390 px có thanh dưới 5 mục
 * với nút + ở giữa; từ 1024 px là thanh trái có chữ, cột giữa và cột phải từ 1280 px.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const account = useAccount();
  const [creating, setCreating] = useState(false);
  const name =
    (account.status === 'ready' && account.account.displayName) || 'Tôi';
  const meActive = isActive(pathname, meMatch);
  const notificationsActive = isActive(pathname, ['/notifications']);
  const title = topbarTitles[pathname];

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Bỏ qua điều hướng
      </a>
      <header className="app-topbar">
        {title ? (
          <p className="app-topbar-title" aria-hidden="true">
            {title}
          </p>
        ) : (
          <BrandLink href="/feed" />
        )}
        <div className="app-topbar-actions">
          <ProgressLink
            href="/search"
            className="icon-control"
            aria-label="Tìm kiếm"
          >
            <MagnifyingGlassIcon size={22} aria-hidden="true" />
          </ProgressLink>
          <NotificationBell
            className="icon-control"
            active={notificationsActive}
          />
        </div>
      </header>

      <nav className="app-nav" aria-label="Điều hướng chính">
        <div className="app-nav-brand">
          <BrandLink href="/feed" />
        </div>
        {leading.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
        <button
          type="button"
          className="nav-create"
          aria-haspopup="dialog"
          aria-expanded={creating}
          onClick={() => setCreating(true)}
        >
          <span className="nav-create-mark">
            <PlusIcon size={22} weight="bold" aria-hidden="true" />
          </span>
          <span className="nav-label">Đăng</span>
        </button>
        {trailing.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} />
        ))}
        <ProgressLink
          href="/me"
          className="nav-link"
          aria-current={meActive ? 'page' : undefined}
        >
          <Avatar size="sm" name={name} />
          <span className="nav-label">Tôi</span>
        </ProgressLink>
        <ProgressLink href="/search" className="nav-link nav-search">
          <MagnifyingGlassIcon size={24} aria-hidden="true" />
          <span className="nav-label">Tìm kiếm</span>
        </ProgressLink>
        <NotificationBell
          className="nav-link nav-search nav-notifications"
          label
          active={notificationsActive}
        />
      </nav>

      <div className="app-main" id="main-content" tabIndex={-1}>
        {useLocalFixtures && (
          <p className="fixture-banner">Bạn đang dùng dữ liệu thử.</p>
        )}
        {children}
      </div>

      <AsideColumn />
      <CreateSheet open={creating} onOpenChange={setCreating} />
    </div>
  );
}
