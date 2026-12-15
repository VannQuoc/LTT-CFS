'use client';

import { ShareFatIcon } from '@phosphor-icons/react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import type { ShareTarget } from '@/shared/api/p1-client';

type Link = { url: string; guest: boolean };

/** Xin link khách (F11); nội dung không công khai thì dùng link trong app. */
async function makeLink(path: string, target?: ShareTarget): Promise<Link> {
  const inApp = {
    url: new URL(path, window.location.origin).toString(),
    guest: false,
  };
  if (!target) return inApp;
  try {
    const share = await p1Client.shareLink(target);
    return {
      url: new URL('/s/' + share.token, window.location.origin).toString(),
      guest: true,
    };
  } catch {
    return inApp;
  }
}

/**
 * Chép link chia sẻ. Có `target` thì tạo link khách xem không cần đăng nhập; chép
 * bằng ClipboardItem nhận promise để Safari vẫn coi là thao tác của người dùng dù
 * phải chờ máy chủ. Bảng chia sẻ của máy mở từ nút trong toast (một lần chạm mới).
 */
export function ShareButton({
  path,
  title,
  target,
  label = 'Chia sẻ',
  className = 'action-btn',
  children,
  labelled = false,
}: {
  path: string;
  title: string;
  target?: ShareTarget;
  label?: string;
  className?: string;
  children?: React.ReactNode;
  /** Giữ `label` làm tên của nút dù có children (children chỉ để trang trí). */
  labelled?: boolean;
}) {
  async function share() {
    const pending = makeLink(path, target);
    let link: Link;
    try {
      if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': pending.then(
              ({ url }) => new Blob([url], { type: 'text/plain' }),
            ),
          }),
        ]);
        link = await pending;
      } else {
        link = await pending;
        await navigator.clipboard.writeText(link.url);
      }
    } catch {
      link = await pending;
      if (typeof navigator.share === 'function') {
        toast('Link đã sẵn sàng.', {
          action: {
            label: 'Chia sẻ',
            onClick: () => void navigator.share({ title, url: link.url }),
          },
        });
      } else {
        toast.error('Chưa chép được link. Thử lại nhé.');
      }
      return;
    }
    toast(
      link.guest
        ? 'Đã chép link. Người nhận mở được mà không cần đăng nhập.'
        : 'Đã chép link. Nội dung này chỉ mở được khi đã đăng nhập.',
      typeof navigator.share === 'function'
        ? {
            action: {
              label: 'Chia sẻ',
              onClick: () =>
                void navigator.share({ title, url: link.url }).catch(() => {}),
            },
          }
        : undefined,
    );
  }

  return (
    <button
      type="button"
      className={className}
      aria-label={children && !labelled ? undefined : label}
      onClick={() => void share()}
    >
      <ShareFatIcon size={20} aria-hidden="true" />
      {children}
    </button>
  );
}
