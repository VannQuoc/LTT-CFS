'use client';

import {
  ArrowLeftIcon,
  ChartBarIcon,
  ListBulletsIcon,
  ShieldCheckIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { AccountMenu, canOpenAdmin, useAccount } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import { useLocalFixtures } from '@/shared/config/env';
import { Button, ErrorState } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { RouteSkeleton } from '@/shared/ui/route-skeleton';
import { ThemeSwitch } from '@/shared/ui/theme-switch';

const sections = [
  { href: '/admin', label: 'Tổng quan', Icon: ChartBarIcon },
  { href: '/admin/posts', label: 'Bài viết', Icon: ListBulletsIcon },
  { href: '/admin/users', label: 'Người dùng', Icon: UsersIcon },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const account = useAccount();
  const path = usePathname();
  const router = useRouter();
  const denied =
    account.status === 'ready'
      ? !canOpenAdmin(account.account)
      : account.status === 'error' &&
        account.cause instanceof P1Error &&
        [401, 403, 404].includes(account.cause.status);

  useEffect(() => {
    if (denied) router.replace('/feed');
  }, [denied, router]);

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
        <ProgressLink className="admin-brand" href="/admin">
          <ShieldCheckIcon size={24} aria-hidden="true" /> Quản trị LTT
        </ProgressLink>
        <div className="admin-header-actions">
          <ThemeSwitch />
          <AccountMenu inAdmin />
        </div>
      </header>
      <nav className="admin-nav" aria-label="Quản trị hệ thống">
        {sections.map(({ href, label, Icon }) => (
          <ProgressLink
            key={href}
            className="nav-item"
            href={href}
            aria-current={path === href ? 'page' : undefined}
          >
            <Icon
              size={24}
              weight={path === href ? 'fill' : 'regular'}
              aria-hidden="true"
            />{' '}
            {label}
          </ProgressLink>
        ))}
        <ProgressLink className="admin-back" href="/feed">
          <ArrowLeftIcon size={20} aria-hidden="true" /> Về bảng tin
        </ProgressLink>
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
