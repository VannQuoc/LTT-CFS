'use client';

import { BookmarkSimpleIcon } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { p1Client } from '@/features/auth';
import { cn } from '@/shared/ui';

export const savedPostsKey = ['posts', 'saved'] as const;

/**
 * Lưu bài vào mục Đã lưu, cập nhật lạc quan. Feed hiện chưa trả trạng thái đã lưu
 * (`saved` chưa có trên DTO) nên mặc định là chưa lưu; lưu lại là thao tác idempotent.
 */
export function SaveButton({
  postId,
  initial = false,
}: {
  postId: string;
  initial?: boolean;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const busy = useRef(false);

  async function toggle() {
    if (busy.current) return;
    busy.current = true;
    const next = !saved;
    setSaved(next);
    try {
      if (next) await p1Client.savePost(postId);
      else await p1Client.unsavePost(postId);
      void client.invalidateQueries({ queryKey: savedPostsKey });
      toast(next ? 'Đã lưu vào mục Đã lưu.' : 'Đã bỏ lưu.', {
        action: next
          ? { label: 'Xem', onClick: () => router.push('/saved') }
          : undefined,
      });
    } catch {
      setSaved(!next);
      toast.error(
        next
          ? 'Chưa lưu được, bạn thử lại nhé.'
          : 'Chưa bỏ lưu được, bạn thử lại nhé.',
      );
    } finally {
      busy.current = false;
    }
  }

  return (
    <button
      type="button"
      className={cn('action-btn', saved && 'is-active')}
      aria-pressed={saved}
      aria-label={saved ? 'Bỏ lưu' : 'Lưu bài'}
      onClick={() => void toggle()}
    >
      <BookmarkSimpleIcon
        size={20}
        weight={saved ? 'fill' : 'regular'}
        aria-hidden="true"
      />
    </button>
  );
}
