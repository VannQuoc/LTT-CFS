'use client';

import { HouseIcon, PencilSimpleLineIcon } from '@phosphor-icons/react';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { AccountMenu } from '@/features/auth';
import { useLocalFixtures } from '@/shared/config/env';
import { BrandLink } from '@/shared/ui/brand';
import { ProgressLink } from '@/shared/ui/progress-link';
import { ThemeSwitch } from '@/shared/ui/theme-switch';

export function SocialShell({ children }: { children: ReactNode }) {
  const feed = usePathname() === '/feed';
  return (
    <div className="social-shell">
      <header className="social-header">
        <BrandLink />
        <ThemeSwitch />
      </header>
      <nav className="social-nav" aria-label="Điều hướng chính">
        <ProgressLink
          href="/feed"
          className="nav-item"
          aria-current={feed ? 'page' : undefined}
        >
          <HouseIcon
            size={24}
            weight={feed ? 'fill' : 'regular'}
            aria-hidden="true"
          />{' '}
          Bảng tin
        </ProgressLink>
        <ProgressLink href="/feed#composer" className="nav-item">
          <PencilSimpleLineIcon size={24} aria-hidden="true" /> Viết bài
        </ProgressLink>
        <AccountMenu />
      </nav>
      <div className="social-content">
        {useLocalFixtures && (
          <p className="fixture-banner">Bạn đang dùng dữ liệu thử.</p>
        )}
        {children}
      </div>
      <aside className="social-aside" aria-label="Cộng đồng">
        <h2>LTT Confession</h2>
        <p>THPT Lý Tự Trọng</p>
        <div className="aside-note">
          <h3>Gửi confession</h3>
          <p>Chọn chế độ ẩn danh trong ô soạn bài để giữ kín tên của bạn.</p>
        </div>
      </aside>
    </div>
  );
}
