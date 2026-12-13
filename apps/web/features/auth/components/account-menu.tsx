'use client';

import {
  CaretDownIcon,
  DevicesIcon,
  PaletteIcon,
  SignOutIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react';
import { useRef } from 'react';
import { Avatar } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { useAdminAccess } from '../model/management';
import { useSignOut } from '../model/use-sign-out';
import { useAccount } from './account-provider';

export function AccountMenu({ inAdmin = false }: { inAdmin?: boolean }) {
  const account = useAccount();
  const { access } = useAdminAccess();
  const name =
    (account.status === 'ready' && account.account.displayName) || 'Tài khoản';
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const { signOut, pending, error } = useSignOut();

  function close() {
    if (details.current) details.current.open = false;
  }

  return (
    <details
      ref={details}
      className="account-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          close();
          summary.current?.focus();
        }
      }}
    >
      <summary ref={summary} className="account-trigger">
        <Avatar size="sm" name={name} />
        <span className="account-name">{name}</span>
        <CaretDownIcon className="account-caret" size={16} aria-hidden="true" />
      </summary>
      <div className="account-popover">
        <ProgressLink href="/settings/appearance" onClick={close}>
          <PaletteIcon size={20} aria-hidden="true" /> Giao diện
        </ProgressLink>
        {inAdmin ? (
          <ProgressLink href="/feed" onClick={close}>
            Về bảng tin
          </ProgressLink>
        ) : (
          <ProgressLink href="/settings/devices" onClick={close}>
            <DevicesIcon size={20} aria-hidden="true" /> Thiết bị đăng nhập
          </ProgressLink>
        )}
        {!inAdmin && access.any && (
          <ProgressLink
            href={access.system ? '/admin' : '/admin/manage'}
            onClick={close}
          >
            <ShieldCheckIcon size={20} aria-hidden="true" /> Quản lý
          </ProgressLink>
        )}
        <button type="button" disabled={pending} onClick={() => void signOut()}>
          <SignOutIcon size={20} aria-hidden="true" />{' '}
          {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </button>
        {error && (
          <p role="alert" className="account-error">
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
