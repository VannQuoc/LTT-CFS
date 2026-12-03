'use client';

import {
  CaretDownIcon,
  DevicesIcon,
  PaletteIcon,
  SignOutIcon,
  ShieldCheckIcon,
} from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Avatar } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { failureMessage } from '../model/messages';
import { canOpenAdmin } from '../model/route-access';
import { getSession, tokenSessionId } from '../model/session';
import { authClient, sessionSync } from '../model/session-runtime';
import { useAccount } from './account-provider';

export function AccountMenu({ inAdmin = false }: { inAdmin?: boolean }) {
  const account = useAccount();
  const name =
    (account.status === 'ready' && account.account.displayName) || 'Tài khoản';
  const router = useRouter();
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  function close() {
    if (details.current) details.current.open = false;
  }

  async function signOut() {
    const session = getSession();
    if (!session) return;
    const id = tokenSessionId(session.accessToken);
    if (!id) {
      setError('Chưa xác định được phiên này. Tải lại trang rồi thử lại.');
      return;
    }
    setPending(true);
    setError('');
    const result = await authClient.revokeSession(session.accessToken, id);
    setPending(false);
    if (!result.ok && result.failure.code !== 'identity.session_not_found') {
      setError(failureMessage(result.failure));
      return;
    }
    if (tokenSessionId(getSession()?.accessToken ?? '') === id) {
      sessionSync().signOut();
      router.replace('/login');
    }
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
        {!inAdmin &&
          account.status === 'ready' &&
          canOpenAdmin(account.account) && (
            <ProgressLink href="/admin" onClick={close}>
              <ShieldCheckIcon size={20} aria-hidden="true" /> Quản trị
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
