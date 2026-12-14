import { z } from 'zod';
import { messagingParticipant } from './messaging-wire.js';
import { mediaStoryAssetResult } from './media-wire.js';

const id = z.uuid();
const empty = z.strictObject({});
const params = z.strictObject({ id });
export const storyAudience = z.enum(['everyone', 'close_friends']);
export const storyOverlay = z.strictObject({
  text: z.string().trim().min(1),
  style: z.enum(['normal', 'rounded', 'handwritten', 'highlight']),
  background: z.enum(['none', 'pill', 'color']),
});
export const storyDraft = z.strictObject({
  mediaId: id,
  posterMediaId: id.optional(),
  audience: storyAudience,
  overlay: storyOverlay.optional(),
});
export const storyItem = storyDraft.extend({
  author: messagingParticipant.optional(),
  mediaType: z.enum(['image', 'video']).optional(),
  id,
  authorId: id,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  seen: z.boolean(),
});
export const storyRing = z.strictObject({
  author: messagingParticipant.optional(),
  authorId: id,
  latestAt: z.iso.datetime(),
  unseen: z.boolean(),
});
export const storyInteraction = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('reply'),
    clientMessageId: id,
    text: z.string().trim().min(1),
  }),
  z.strictObject({
    kind: z.literal('reaction'),
    clientMessageId: id,
    reaction: z.enum(['like', 'love', 'haha', 'wow', 'sad', 'angry']),
  }),
]);
const ringsQuery = z.strictObject({ cursor: id.optional() });
function route<
  P extends z.ZodType,
  Q extends z.ZodType,
  B extends z.ZodType,
  R extends z.ZodType,
>(
  method: 'GET' | 'POST' | 'PUT',
  suffix: string,
  params: P,
  query: Q,
  body: B,
  result: R,
) {
  return {
    method,
    path: `/internal/v1/stories${suffix}` as const,
    publicPath: `/api/v1/stories${suffix}` as const,
    target: 'content',
    permission: 'OWN_SESSION',
    callers: ['gateway'],
    params,
    query,
    body,
    result,
  } as const;
}
export const storyRoutes = {
  create: route('POST', '', empty, empty, storyDraft, storyItem),
  rings: route(
    'GET',
    '',
    empty,
    ringsQuery,
    empty,
    z.strictObject({ items: z.array(storyRing), nextCursor: id.nullable() }),
  ),
  byAuthor: route(
    'GET',
    '/authors/:id',
    params,
    empty,
    empty,
    z.strictObject({ items: z.array(storyItem) }),
  ),
  detail: route('GET', '/:id', params, empty, empty, storyItem),
  viewed: route('POST', '/:id/views', params, empty, empty, empty),
  viewers: route(
    'GET',
    '/:id/viewers',
    params,
    ringsQuery,
    empty,
    z.strictObject({
      items: z.array(
        z.strictObject({
          userId: id,
          viewedAt: z.iso.datetime(),
          profile: messagingParticipant.optional(),
        }),
      ),
      nextCursor: id.nullable(),
    }),
  ),
  closeFriends: route(
    'PUT',
    '/close-friends',
    empty,
    empty,
    z.union([
      z.strictObject({ userIds: z.array(id) }),
      z.strictObject({ accountIds: z.array(id) }),
    ]),
    empty,
  ),
  listCloseFriends: route(
    'GET',
    '/close-friends',
    empty,
    empty,
    empty,
    z.strictObject({
      userIds: z.array(id),
      accounts: z.array(messagingParticipant).optional(),
    }),
  ),
  asset: route(
    'GET',
    '/:id/media',
    params,
    empty,
    empty,
    mediaStoryAssetResult,
  ),
  interact: route(
    'POST',
    '/:id/interactions',
    params,
    empty,
    storyInteraction,
    z.strictObject({ conversationId: id, messageId: id }),
  ),
} as const;
export const storyProfilesRoute = {
  target: 'community',
  method: 'POST',
  path: '/internal/v1/community/story-profiles',
  permission: 'SERVICE',
  callers: ['content'],
} as const;
export const storyProfilesInput = z.union([
  z.strictObject({ actorId: id, accountIds: z.array(id) }),
  z.strictObject({ actorId: id, userIds: z.array(id) }),
]);
export const storyProfilesResult = z.strictObject({
  items: z.array(z.strictObject({ userId: id, profile: messagingParticipant })),
});
export const storyMediaTypesRoute = {
  target: 'media',
  method: 'POST',
  path: '/internal/v1/media/story-types',
  permission: 'SERVICE',
  callers: ['content'],
} as const;
export const storyMediaTypesInput = z.strictObject({ targets: z.array(id) });
export const storyMediaTypesResult = z.strictObject({
  items: z.array(z.strictObject({ id, mediaType: z.enum(['image', 'video']) })),
});
export const postOptionsRoute = {
  target: 'content',
  method: 'GET',
  path: '/internal/v1/content/post-options',
  publicPath: '/api/content/post-options',
  permission: 'OWN_SESSION',
  callers: ['gateway'],
  params: empty,
  query: empty,
  body: empty,
  result: z.strictObject({
    expiryHours: z.strictObject({
      hour: z.int(),
      day: z.int(),
      three_days: z.int(),
      week: z.int(),
    }),
    maxLength: z.int().optional(),
    maxImages: z.int().optional(),
  }),
} as const;
export const storyDirectMessageRoute = {
  method: 'POST',
  path: '/internal/v1/messaging/story-interaction',
  target: 'messaging',
  permission: 'SERVICE',
  callers: ['content'],
} as const;
export const storyDirectMessageInput = z.strictObject({
  actorId: id,
  recipientId: id,
  storyId: id,
  interaction: storyInteraction,
});
