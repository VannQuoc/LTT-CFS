'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { mediaClient } from '@/features/auth';
import type { MediaPurpose } from '@/shared/api/media-client';
import { P1Error } from '@/shared/api/p1-client';
import { prepareImage } from '@/shared/lib/image';
import { waitUntilReady } from './wait';

export type UploadStatus =
  'preparing' | 'uploading' | 'processing' | 'ready' | 'failed';
export type UploadItem = {
  key: string;
  preview: string;
  status: UploadStatus;
  /** ID ảnh trong Media khi đã có phiếu. */
  id?: string;
  error?: string;
};

export const acceptedImages = 'image/jpeg,image/png,image/webp,image/gif';
function message(error: unknown) {
  if (error instanceof P1Error && error.status === 413) return 'Ảnh quá lớn.';
  if (error instanceof P1Error && error.status === 403)
    return 'Bạn chưa được đính kèm ảnh.';
  if (error instanceof P1Error && error.status === 429)
    return 'Tải nhiều quá, thử lại sau ít phút.';
  return 'Chưa tải được ảnh này.';
}

/**
 * Tải nhiều ảnh song song: nén trên máy, xin phiếu Media, PUT lên kho, báo xong và
 * đợi ảnh sẵn sàng. Chỉ ảnh `ready` mới được gửi kèm (docs/api/campus.md).
 */
export function useImageUpload(purpose: MediaPurpose, max: number) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const previews = useRef(new Set<string>());

  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const patch = useCallback(
    (key: string, change: Partial<UploadItem>) =>
      setItems((list) =>
        list.map((item) => (item.key === key ? { ...item, ...change } : item)),
      ),
    [],
  );

  const run = useCallback(
    async (key: string, file: File) => {
      try {
        const prepared = await prepareImage(file);
        patch(key, { status: 'uploading' });
        const ticket = await mediaClient.ticket(purpose, {
          size: prepared.blob.size,
          type: prepared.type,
        });
        patch(key, { id: ticket.id });
        await mediaClient.put(ticket, prepared.blob);
        patch(key, { status: 'processing' });
        const done = await waitUntilReady(
          (id) => mediaClient.asset(id),
          await mediaClient.complete(ticket.id),
        );
        patch(
          key,
          done.state === 'ready'
            ? { status: 'ready' }
            : {
                status: 'failed',
                error:
                  done.state === 'rejected'
                    ? 'Ảnh không qua kiểm tra.'
                    : 'Ảnh xử lý lâu quá, thử lại sau.',
              },
        );
      } catch (error) {
        patch(key, { status: 'failed', error: message(error) });
      }
    },
    [patch, purpose],
  );

  const add = useCallback(
    (files: FileList | File[]) => {
      const room = max - items.length;
      const picked = [...files]
        .filter((file) => acceptedImages.split(',').includes(file.type))
        .slice(0, Math.max(0, room));
      const added = picked.map((file) => {
        const preview = URL.createObjectURL(file);
        previews.current.add(preview);
        return {
          item: {
            key: crypto.randomUUID(),
            preview,
            status: 'preparing' as const,
          },
          file,
        };
      });
      setItems((list) => [...list, ...added.map(({ item }) => item)]);
      for (const { item, file } of added) void run(item.key, file);
      return files.length - picked.length;
    },
    [items.length, max, run],
  );

  const remove = useCallback((key: string) => {
    setItems((list) => {
      const item = list.find((entry) => entry.key === key);
      if (item) {
        URL.revokeObjectURL(item.preview);
        previews.current.delete(item.preview);
      }
      return list.filter((entry) => entry.key !== key);
    });
  }, []);

  return {
    items,
    add,
    remove,
    readyIds: items.flatMap((item) =>
      item.status === 'ready' && item.id ? [item.id] : [],
    ),
    busy: items.some(
      (item) => item.status !== 'ready' && item.status !== 'failed',
    ),
  };
}
