'use client';

import { BellIcon } from '@phosphor-icons/react';
import { ProgressLink } from '@/shared/ui/progress-link';
import { useUnreadCount } from './use-notifications';

/** Chuông có số chưa đọc; trình đọc màn hình nghe được số trong nhãn. */
export function NotificationBell({
  className,
  label = false,
  active = false,
}: {
  className: string;
  label?: boolean;
  active?: boolean;
}) {
  const unread = useUnreadCount().data ?? 0;
  const badge = unread > 99 ? '99+' : String(unread);
  return (
    <ProgressLink
      href="/notifications"
      className={className}
      aria-current={active ? 'page' : undefined}
      aria-label={
        label
          ? undefined
          : unread
            ? `Thông báo, ${unread} chưa đọc`
            : 'Thông báo'
      }
    >
      <span className="bell-mark">
        <BellIcon
          size={label ? 24 : 22}
          weight={active ? 'fill' : 'regular'}
          aria-hidden="true"
        />
        {unread > 0 && (
          <span className="bell-badge" aria-hidden={label ? undefined : true}>
            {label && <span className="sr-only">, </span>}
            {badge}
            {label && <span className="sr-only"> chưa đọc</span>}
          </span>
        )}
      </span>
      {label && <span className="nav-label">Thông báo</span>}
    </ProgressLink>
  );
}
