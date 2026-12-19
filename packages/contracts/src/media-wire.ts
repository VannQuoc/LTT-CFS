import { z } from 'zod';

export const profileMedia = z.strictObject({
  avatarMediaId: z.uuid().nullable().optional(),
  bannerMediaId: z.uuid().nullable().optional(),
});
export const mediaProfileInput = profileMedia.extend({ ownerId: z.uuid() });

export const mediaVariantWidths = [320, 720, 1080] as const;

const empty = z.strictObject({});
const id = z.strictObject({ id: z.uuid() });
export const mediaType = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const mediaUploadType = mediaType.or(z.literal('video/mp4'));
export const mediaTicketInput = z.strictObject({
  purpose: z.enum([
    'post',
    'story',
    'message',
    'view_once',
    'avatar',
    'cover',
    'campus',
  ]),
  bytes: z.int().positive(),
  type: mediaUploadType,
});
export const mediaStoryVideoScope = z.strictObject({
  schoolId: z.uuid().optional(),
});
export const storyVideoOptions = z.strictObject({
  enabled: z.boolean(),
  maxBytes: z.int().positive(),
  maxSeconds: z.int().positive(),
  maxLongEdge: z.int().positive(),
  maxFps: z.int().positive(),
  maxBitrateKbps: z.int().positive(),
});
export const mediaAssetIds = z
  .array(z.uuid())
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length);
export const mediaPostInput = z.strictObject({
  targetId: z.uuid(),
  ownerId: z.uuid(),
  assets: mediaAssetIds,
  expiresAt: z.iso.datetime().optional(),
  purpose: z.enum(['story', 'view_once']).optional(),
  posterMediaId: z.uuid().optional(),
});
export const mediaHoldInput = z.strictObject({
  caseId: z.uuid(),
  targetId: z.uuid(),
});
export const mediaEvidenceInput = z.strictObject({ caseId: z.uuid() });
export const mediaAccepted = z.strictObject({ accepted: z.boolean() });
export const mediaMessageImageInput = z.strictObject({
  targetId: z.uuid(),
  mediaId: z.uuid(),
  viewOnceUntil: z.iso.datetime().optional(),
});
export const mediaMessageImageResult = z.strictObject({
  url: z.url().nullable(),
});
export const mediaStoryAssetInput = mediaMessageImageInput.extend({
  posterMediaId: z.uuid().optional(),
});
export const mediaStoryAssetResult = mediaMessageImageResult.extend({
  posterUrl: z.url().nullable().optional(),
});
export const mediaPostPublished = 'content.post.media_published.v1';
export const mediaPostPayload = z.strictObject({
  targetId: z.uuid(),
  scope: z.enum(['public', 'private', 'story', 'ephemeral', 'hidden']),
  revision: z.int().positive(),
  expiresAt: z.iso.datetime({ offset: true }).nullable(),
});

const status = z.strictObject({
  id: z.uuid(),
  state: z.enum(['ticket', 'queued', 'ready', 'rejected', 'deleted']),
  scanStatus: z.enum(['pending', 'done', 'failed', 'skipped']),
  blurhash: z.string().nullable(),
  variants: z.array(
    z.strictObject({
      width: z.int(),
      height: z.int(),
      url: z.url(),
    }),
  ),
});
export const mediaAssetBatchQuery = z.strictObject({
  ids: z
    .string()
    .min(1)
    .transform((value) => value.split(','))
    .pipe(z.array(z.uuid()).min(1)),
});

function route<P, Q, B, R>(
  method: 'POST' | 'GET',
  suffix: string,
  params: z.ZodType<P>,
  query: z.ZodType<Q>,
  body: z.ZodType<B>,
  result: z.ZodType<R>,
) {
  return {
    method,
    path: `/internal/v1/media${suffix}` as const,
    publicPath: `/api/media${suffix}` as const,
    target: 'media',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
    params,
    query,
    body,
    result,
  } as const;
}
export const mediaRoutes = {
  assets: route(
    'GET',
    '/assets',
    empty,
    mediaAssetBatchQuery,
    empty,
    z.strictObject({ items: z.array(status) }),
  ),
  ticket: route(
    'POST',
    '/tickets',
    empty,
    empty,
    mediaTicketInput,
    z.strictObject({
      id: z.uuid(),
      url: z.url(),
      expiresAt: z.iso.datetime(),
      headers: z.strictObject({
        'content-type': mediaUploadType,
        'content-length': z.string(),
        'if-none-match': z.literal('*'),
      }),
    }),
  ),
  complete: route('POST', '/tickets/:id/complete', id, empty, empty, status),
  asset: route('GET', '/assets/:id', id, empty, empty, status),
  storyVideoOptions: route(
    'GET',
    '/story-video-options',
    empty,
    empty,
    empty,
    storyVideoOptions,
  ),
};
export const campusMediaPublished = 'campus.place.media.published.v1';
export const campusMediaRemoved = 'campus.place.media.removed.v1';
export const campusMediaTarget = z.strictObject({ targetId: z.uuid() });

// Nền bản đồ do Campus tạo: Media chỉ cấp URL PUT có hạn vào bucket công khai
// dưới `basemap/<schoolId>/<buildId>/` và xoá thư mục đó (Campus không giữ khoá R2).
export const mediaBasemapPath = z
  .string()
  .min(1)
  .max(200)
  .regex(
    /^[A-Za-z0-9@_-][A-Za-z0-9 @._-]*(\/[A-Za-z0-9@_-][A-Za-z0-9 @._-]*)*$/u,
  )
  .refine((path) => !path.split('/').some((part) => part.includes('..')));
export const mediaBasemapContentType = z.enum([
  'application/vnd.pmtiles',
  'application/x-protobuf',
  'application/json',
  'image/png',
]);
const basemapFolder = z.strictObject({ schoolId: z.uuid(), buildId: z.uuid() });
export const mediaBasemapUploadInput = basemapFolder.extend({
  files: z
    .array(
      z.strictObject({
        path: mediaBasemapPath,
        bytes: z.int().positive(),
        contentType: mediaBasemapContentType,
      }),
    )
    .min(1)
    .max(64)
    .refine((files) => new Set(files.map((f) => f.path)).size === files.length),
});
export const mediaBasemapUploadResult = z.strictObject({
  baseUrl: z.url({ protocol: /^https?$/u }),
  uploads: z.array(
    z.strictObject({
      path: mediaBasemapPath,
      url: z.url({ protocol: /^https?$/u }),
    }),
  ),
});
export const mediaBasemapDeleteInput = basemapFolder;

export const mediaServiceRoutes = {
  basemapUploads: {
    method: 'POST',
    path: '/internal/v1/media/basemap/uploads',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  basemapDelete: {
    method: 'POST',
    path: '/internal/v1/media/basemap/delete',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  timetableOriginal: {
    method: 'POST',
    path: '/internal/v1/media/timetable/original',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  timetableDownload: {
    method: 'POST',
    path: '/internal/v1/media/timetable/download',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  storyAsset: {
    method: 'POST',
    path: '/internal/v1/media/story-asset',
    target: 'media',
    permission: 'SERVICE',
    callers: ['content'],
  },
  reserveMessage: {
    method: 'POST',
    path: '/internal/v1/media/message-reservations',
    permission: 'SERVICE',
    target: 'media',
    callers: ['messaging'],
  },
  messageImage: {
    method: 'POST',
    path: '/internal/v1/media/message-image',
    permission: 'SERVICE',
    target: 'media',
    callers: ['messaging'],
  },
  reserveProfile: {
    method: 'POST',
    path: '/internal/v1/media/profile/reserve',
    permission: 'SERVICE',
    target: 'media',
    callers: ['gateway'],
  },
  reserveCampus: {
    method: 'POST',
    path: '/internal/v1/media/campus/reservations',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  campusPhotos: {
    method: 'POST',
    path: '/internal/v1/media/campus/photos',
    permission: 'SERVICE',
    target: 'media',
    callers: ['campus'],
  },
  reserve: {
    method: 'POST',
    path: '/internal/v1/media/post-reservations',
    permission: 'SERVICE',
    target: 'media',
    callers: ['content'],
  },
  hold: {
    method: 'POST',
    path: '/internal/v1/media/holds',
    permission: 'SERVICE',
    target: 'media',
    callers: ['content', 'messaging'],
  },
  evidence: {
    method: 'POST',
    path: '/internal/v1/media/evidence',
    permission: 'SERVICE',
    target: 'media',
    callers: ['content', 'messaging'],
  },
} as const;
export const mediaEvidenceResult = z.array(status);
