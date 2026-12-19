import { z } from 'zod';
import { createGatewayRequest, json, P1Error, segment } from './p1-client';

// Luồng tải ảnh của Media (packages/contracts media-wire.ts): xin phiếu, PUT thẳng
// lên kho với đúng header phiếu cấp, báo xong, rồi đợi ảnh qua xử lý.
const mediaType = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  // Video story (T30), chỉ khi bật `release.storyVideo`.
  'video/mp4',
]);
const ticket = z.object({
  id: z.string(),
  url: z.string(),
  expiresAt: z.string(),
  headers: z.object({
    'content-type': mediaType,
    'content-length': z.string(),
    'if-none-match': z.literal('*'),
  }),
});
const asset = z.object({
  id: z.string(),
  state: z.enum(['ticket', 'queued', 'ready', 'rejected', 'deleted']),
  scanStatus: z.string(),
  blurhash: z.string().nullable(),
  variants: z.array(
    z.object({ width: z.int(), height: z.int(), url: z.string() }),
  ),
});

// Giới hạn video story lấy từ config quản trị (media.upload.*, media.worker.*).
// Đề xuất cho backend; mọi trường tuỳ chọn, thiếu thì web không cho chọn video.
const positive = z.number().positive().optional().catch(undefined);
const storyVideoOptions = z.object({
  enabled: z.boolean().optional().catch(undefined),
  maxBytes: positive,
  maxSeconds: positive,
  maxLongEdge: positive,
  maxFps: positive,
  maxBitrateKbps: positive,
});

export type StoryVideoOptions = z.output<typeof storyVideoOptions>;
export type MediaType = z.output<typeof mediaType>;
export type MediaAsset = z.output<typeof asset>;
export type MediaPurpose =
  'post' | 'story' | 'message' | 'view_once' | 'avatar' | 'cover' | 'campus';

export function createMediaClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read } = createGatewayRequest(request, accessToken);
  const assetPath = (id: string) => '/media/assets/' + segment(id);
  return {
    ticket: (purpose: MediaPurpose, file: { size: number; type: MediaType }) =>
      read(
        '/media/tickets',
        ticket,
        json({ purpose, bytes: file.size, type: file.type }),
      ),
    /** PUT không kèm token: URL ký sẵn chỉ dùng được một lần cho đúng tệp. */
    async put(
      upload: z.output<typeof ticket>,
      body: Blob,
      signal?: AbortSignal,
    ) {
      const response = await request(upload.url, {
        method: 'PUT',
        headers: upload.headers,
        body,
        credentials: 'omit',
        signal,
      });
      if (!response.ok) throw new P1Error(response.status, 'upload_failed');
    },
    complete: (id: string) =>
      read('/media/tickets/' + segment(id) + '/complete', asset, {
        method: 'POST',
      }),
    asset: (id: string, signal?: AbortSignal) =>
      read(assetPath(id), asset, { signal }),
    /**
     * Đọc nhiều ảnh một lần (Media A3). Ảnh không tồn tại hay không được xem bị bỏ
     * qua lặng lẽ, nên nơi gọi coi ảnh thiếu trong kết quả là không xem được.
     */
    assets: (ids: readonly string[], signal?: AbortSignal) =>
      read(
        '/media/assets?' + new URLSearchParams({ ids: ids.join(',') }),
        z.object({ items: z.array(asset) }),
        { signal },
      ),
    storyVideoOptions: (signal?: AbortSignal) =>
      read('/media/story-video-options', storyVideoOptions, { signal }),
  };
}

export type MediaClient = ReturnType<typeof createMediaClient>;
