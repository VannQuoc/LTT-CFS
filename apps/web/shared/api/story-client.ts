import { z } from 'zod';
import { createGatewayRequest, json, segment } from './p1-client';

// Schema phía client cho docs/api/stories.md (hợp đồng gốc: packages/contracts
// story-wire.ts). Không strict để backend thêm trường mà web cũ không hỏng.
const time = z.iso.datetime({ offset: true });
// Hồ sơ công khai đi kèm story, người xem, bạn thân. Đề xuất bổ sung cho T30;
// thiếu thì web hiện tên chung.
const person = z.object({
  accountId: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarMediaId: z.string().nullable().catch(null),
});
export const storyStyles = [
  'normal',
  'rounded',
  'handwritten',
  'highlight',
] as const;
export const storyBackgrounds = ['none', 'pill', 'color'] as const;
const overlay = z.object({
  text: z.string(),
  style: z.enum(storyStyles).catch('normal'),
  background: z.enum(storyBackgrounds).catch('none'),
});
const audience = z.enum(['everyone', 'close_friends']);
const story = z.object({
  id: z.string(),
  authorId: z.string(),
  mediaId: z.string(),
  audience: audience.catch('everyone'),
  overlay: overlay.optional().catch(undefined),
  createdAt: time,
  expiresAt: time,
  seen: z.boolean(),
  author: person.optional().catch(undefined),
  /** Đề xuất bổ sung cho T30; thiếu thì web thử ảnh trước rồi tới video. */
  mediaType: z.enum(['image', 'video']).optional().catch(undefined),
});
const ring = z.object({
  authorId: z.string(),
  latestAt: time,
  unseen: z.boolean(),
  author: person.optional().catch(undefined),
});
const viewer = z.object({
  userId: z.string(),
  viewedAt: time,
  profile: person.optional().catch(undefined),
});
const closeFriends = z.object({
  userIds: z.array(z.string()),
  accounts: z.array(person).optional().catch(undefined),
});
const empty = z.object({});

export type Story = z.output<typeof story>;
export type StoryRing = z.output<typeof ring>;
export type StoryViewer = z.output<typeof viewer>;
export type StoryPerson = z.output<typeof person>;
export type StoryAudience = z.output<typeof audience>;
export type StoryOverlay = z.output<typeof overlay>;
export type StoryStyle = (typeof storyStyles)[number];
export type StoryBackground = (typeof storyBackgrounds)[number];
export type StoryReaction = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry';
export type StoryInteraction =
  | { kind: 'reply'; clientMessageId: string; text: string }
  | { kind: 'reaction'; clientMessageId: string; reaction: StoryReaction };

export function createStoryClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  const base = '/v1/stories';
  const one = (id: string) => base + '/' + segment(id);
  return {
    rings: (cursor?: string, signal?: AbortSignal) =>
      read(
        withQuery(base, { cursor }),
        z.object({ items: z.array(ring), nextCursor: z.string().nullable() }),
        { signal },
      ),
    byAuthor: (accountId: string, signal?: AbortSignal) =>
      read(
        base + '/authors/' + segment(accountId),
        z.object({ items: z.array(story) }),
        { signal },
      ),
    create: (input: {
      mediaId: string;
      /** Ảnh poster tải riêng cho video (D-073 backend); ảnh thì bỏ trống. */
      posterMediaId?: string;
      audience: StoryAudience;
      overlay?: StoryOverlay;
    }) => read(base, story, json(input)),
    /** URL ký ngắn hạn; `null` khi Media chưa cấp được. Video có thêm poster. */
    asset: (id: string, signal?: AbortSignal) =>
      read(
        one(id) + '/media',
        z.object({
          url: z.string().nullable(),
          posterUrl: z.string().nullable().optional().catch(undefined),
        }),
        { signal },
      ),
    viewed: (id: string) => read(one(id) + '/views', empty, json({})),
    viewers: (id: string, cursor?: string, signal?: AbortSignal) =>
      read(
        withQuery(one(id) + '/viewers', { cursor }),
        z.object({
          items: z.array(viewer),
          nextCursor: z.string().nullable(),
        }),
        { signal },
      ),
    closeFriends: (signal?: AbortSignal) =>
      read(base + '/close-friends', closeFriends, { signal }),
    /** Chọn theo mã tài khoản (đề xuất T30), vì danh sách bạn bè chỉ có mã này. */
    setCloseFriends: (accountIds: string[]) =>
      read(base + '/close-friends', empty, json({ accountIds }, 'PUT')),
    interact: (id: string, input: StoryInteraction) =>
      read(
        one(id) + '/interactions',
        z.object({ conversationId: z.string(), messageId: z.string() }),
        json(input),
      ),
  };
}

export type StoryClient = ReturnType<typeof createStoryClient>;
