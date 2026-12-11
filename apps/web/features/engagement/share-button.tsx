'use client';

import { ShareFatIcon } from '@phosphor-icons/react';
import { toast } from 'sonner';

/**
 * Chia sẻ đường dẫn bài. Trên điện thoại dùng bảng chia sẻ của máy, nơi khác chép
 * link. Link khách xem không cần đăng nhập (F11) đến sau khi có trang xem token.
 */
export function ShareButton({ path, title }: { path: string; title: string }) {
  async function share() {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch (cause) {
        if (cause instanceof DOMException && cause.name === 'AbortError')
          return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Đã chép link.');
    } catch {
      toast.error(
        'Chưa chép được link. Bạn giữ ngón tay trên thanh địa chỉ để chép nhé.',
      );
    }
  }

  return (
    <button
      type="button"
      className="action-btn"
      aria-label="Chia sẻ"
      onClick={() => void share()}
    >
      <ShareFatIcon size={20} aria-hidden="true" />
    </button>
  );
}
