'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';

/**
 * Thanh trang con: nút quay lại và tên trang. Trên điện thoại thanh này nằm ở chỗ
 * thanh đầu (`.page-bar:has(> .page-bar-title)` trong app.css), như `.top.sub` của bản mẫu.
 */
export function BackBar({
  title,
  id,
  kicker,
  fallback = '/me',
}: {
  title: string;
  id: string;
  kicker?: string;
  fallback?: string;
}) {
  const router = useRouter();
  return (
    <div className="page-bar">
      <button
        type="button"
        className="icon-control"
        aria-label="Quay lại"
        onClick={() =>
          window.history.length > 1 ? router.back() : router.push(fallback)
        }
      >
        <ArrowLeftIcon size={22} aria-hidden="true" />
      </button>
      <h1 id={id} className="page-bar-title">
        {kicker && (
          <span className="page-bar-kicker" aria-hidden="true">
            {kicker}
          </span>
        )}
        {title}
      </h1>
    </div>
  );
}
