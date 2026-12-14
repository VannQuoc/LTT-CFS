'use client';

import { mediaClient } from '@/features/auth';
import type { MediaPurpose } from '@/shared/api/media-client';
import { prepareImage } from '@/shared/lib/image';
import { videoPollDelays, waitUntilReady } from './wait';

export type UploadStage = 'uploading' | 'processing';

/**
 * Tải một tệp lên Media: nén ảnh trên máy (video gửi nguyên), xin phiếu, PUT lên
 * kho, báo xong rồi đợi xử lý. Trả bản ghi cuối (ready, rejected hoặc còn chờ).
 */
export async function uploadMedia(
  purpose: MediaPurpose,
  file: File,
  onStage?: (stage: UploadStage, id?: string) => void,
) {
  const video = file.type === 'video/mp4';
  const prepared = video
    ? { blob: file as Blob, type: 'video/mp4' as const }
    : await prepareImage(file);
  onStage?.('uploading');
  const ticket = await mediaClient.ticket(purpose, {
    size: prepared.blob.size,
    type: prepared.type,
  });
  await mediaClient.put(ticket, prepared.blob);
  onStage?.('processing', ticket.id);
  return waitUntilReady(
    (id) => mediaClient.asset(id),
    await mediaClient.complete(ticket.id),
    undefined,
    video ? videoPollDelays : undefined,
  );
}
