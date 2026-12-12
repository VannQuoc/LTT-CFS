'use client';

import {
  BellSimpleIcon,
  BookmarkSimpleIcon,
  LockSimpleIcon,
  CaretRightIcon,
  DevicesIcon,
  HashIcon,
  MagnifyingGlassIcon,
  PaletteIcon,
  PencilSimpleIcon,
  ShieldCheckIcon,
  SignOutIcon,
} from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useAccount, useAdminAccess, useSignOut } from '@/features/auth';
import { ThemeSwitch } from '@/features/appearance';
import { Avatar, Skeleton } from '@/shared/ui';
import { useMyProfile } from './use-my-profile';

type Row = { href: string; label: string; icon: Icon };

const shortcuts: Row[] = [
  { href: '/saved', label: 'Đã lưu', icon: BookmarkSimpleIcon },
  { href: '/search', label: 'Tìm kiếm', icon: MagnifyingGlassIcon },
  { href: '/explore', label: 'Hashtag', icon: HashIcon },
];

const settings: Row[] = [
  { href: '/settings/profile', label: 'Sửa hồ sơ', icon: PencilSimpleIcon },
  { href: '/settings/notifications', label: 'Thông báo', icon: BellSimpleIcon },
  { href: '/settings/privacy', label: 'Quyền riêng tư', icon: LockSimpleIcon },
  { href: '/settings/appearance', label: 'Giao diện', icon: PaletteIcon },
  { href: '/settings/devices', label: 'Thiết bị đăng nhập', icon: DevicesIcon },
];

/** Mục Tôi kiểu menu Facebook, thứ tự cố định (navigation.md §4). */
export function MeMenu() {
  const account = useAccount();
  const profile = useMyProfile();
  const { signOut, pending, error } = useSignOut();
  const name =
    profile.data?.displayName ||
    (account.status === 'ready' && account.account.displayName) ||
    'Tài khoản';
  const { access } = useAdminAccess();

  return (
    <main className="page" aria-labelledby="me-title">
      <div className="page-bar">
        <h1 id="me-title" className="page-title">
          Tôi
        </h1>
        <ThemeSwitch />
      </div>

      {profile.data ? (
        <Link
          href={'/u/' + encodeURIComponent(profile.data.handle)}
          className="me-card"
        >
          <Avatar size="lg" name={name} />
          <span className="me-card-text">
            <strong>{name}</strong>
            <span>@{profile.data.handle} · Xem trang cá nhân</span>
          </span>
          <CaretRightIcon size={20} aria-hidden="true" />
        </Link>
      ) : (
        <div className="me-card" aria-busy={profile.isPending}>
          <Skeleton className="size-16 rounded-full" />
          <span className="me-card-text">
            {profile.isError ? (
              <span>Chưa tải được hồ sơ.</span>
            ) : (
              <Skeleton className="h-5 w-40" />
            )}
          </span>
        </div>
      )}

      <h2 className="section-title">Lối tắt</h2>
      <ul className="shortcut-grid">
        {shortcuts.map(({ href, label, icon: RowIcon }) => (
          <li key={href}>
            <Link href={href} className="shortcut">
              <span className="shortcut-icon">
                <RowIcon size={22} aria-hidden="true" />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>

      {access.any && (
        <Link
          href={access.system ? '/admin' : '/admin/manage'}
          className="manage-card"
        >
          <ShieldCheckIcon size={24} aria-hidden="true" />
          <span>
            <strong>{access.system ? 'Quản trị hệ thống' : 'Quản lý'}</strong>
            <span>
              {access.system
                ? 'Cài đặt, bài viết, người dùng, tình trạng'
                : 'Trường, nhóm và trang bạn quản lý'}
            </span>
          </span>
          <CaretRightIcon size={20} aria-hidden="true" />
        </Link>
      )}

      <h2 className="section-title">Cài đặt</h2>
      <ul className="menu-group">
        {settings.map(({ href, label, icon: RowIcon }) => (
          <li key={href}>
            <Link href={href} className="menu-row">
              <RowIcon size={20} aria-hidden="true" />
              <span>{label}</span>
              <CaretRightIcon size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="menu-row"
            disabled={pending}
            onClick={() => void signOut()}
          >
            <SignOutIcon size={20} aria-hidden="true" />
            <span>{pending ? 'Đang đăng xuất…' : 'Đăng xuất'}</span>
          </button>
        </li>
      </ul>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </main>
  );
}
