import { z } from 'zod';
import { academicFields } from './academic-wire.js';
import { mediaAssetIds } from './media-wire.js';

const dateTime = z.iso.datetime();
const cursor = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/u);
export const postId = z.uuidv7();
export const confessionId = z.uuidv4();
export const publicPostId = z.union([postId, confessionId]);
export const postParams = z.strictObject({ id: publicPostId });
export const adminUserParams = z.strictObject({ id: z.uuid() });
export const postStatus = z.enum(['visible', 'hidden']);
export const hashtagMaxLength = 128;
export const hashtagName = z
  .string()
  .min(1)
  .max(hashtagMaxLength)
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_]*$/u);
export const hashtagParams = z.strictObject({ tag: hashtagName });
export const hashtagItem = z.strictObject({
  key: hashtagName,
  display: hashtagName,
});
export const trendingHashtags = z.array(
  hashtagItem.extend({ count: z.int().positive() }),
);
export const postAudience = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('public') }),
  z.strictObject({ kind: z.literal('followers') }),
  z.strictObject({
    kind: z.literal('school'),
    schoolId: z.uuid(),
    spaceId: z.uuid().optional(),
  }),
  z.strictObject({
    kind: z.enum(['group-public', 'group-members']),
    groupId: z.uuid(),
    spaceId: z.uuid().optional(),
  }),
]);
export const postExpiry = z.enum(['hour', 'day', 'three_days', 'week']);
export const newPost = z.strictObject({
  body: z.string().trim().min(1),
  anonymous: z.boolean(),
  mediaIds: mediaAssetIds.optional(),
  audience: postAudience.optional(),
  expiry: postExpiry.optional(),
});
export const postAuthor = z.strictObject({
  id: z.uuid(),
  displayName: z.string().min(1),
});
export const mentionItem = postAuthor.extend({
  handle: z.string(),
  tokens: z.array(z.string()).min(1),
});
export const editPost = newPost.pick({ body: true });
export const actAsHeader = 'x-act-as';
export const actingAccountHeader = 'x-acting-account-id';
export const actingAccountId = z.uuid();

export const internalNewPost = newPost.extend({
  displayName: postAuthor.shape.displayName.optional(),
});
const postFields = z.strictObject({
  id: publicPostId,
  body: z.string(),
  createdAt: dateTime,
  expiresAt: dateTime.optional(),
  anonymous: z.boolean(),
  author: postAuthor.nullable(),
  mine: z.boolean(),
  saved: z.boolean().optional(),
  commentCount: z.number().int().nonnegative().optional(),
  confessionNumber: z.number().int().positive().optional(),
  audience: postAudience.optional(),
  mediaIds: mediaAssetIds.optional(),
  mentions: z.array(mentionItem).min(1).optional(),
  hashtags: z.array(hashtagItem).min(1).optional(),
});
const privateAuthor = (post: { anonymous: boolean; author: unknown }) =>
  post.anonymous ? post.author === null : post.author !== null;
export const postItem = postFields.refine(privateAuthor);
export const adminPostItem = postFields
  .extend({ status: postStatus })
  .refine(privateAuthor);
// Gateway vẫn đọc được phản hồi từ bản Content trước C1b khi cập nhật cuốn chiếu.
const correctId = (post: { id: string; anonymous: boolean }) =>
  (post.anonymous ? confessionId : postId).safeParse(post.id).success;
export const currentPostItem = postItem.refine(correctId);
export const currentAdminPostItem = adminPostItem.refine(correctId);
export const postSearchResults = z.array(
  postFields
    .omit({ mine: true, mentions: true })
    .refine(privateAuthor)
    .refine(correctId),
);

function page<T extends z.ZodType>(item: T) {
  return z.strictObject({
    items: z.array(item),
    nextCursor: cursor.nullable(),
  });
}

export const feedPage = page(postItem);
export const adminPostPage = page(adminPostItem);
export const feedQuery = z.strictObject({
  scope: z.enum(['for_you', 'following']).optional(),
  cursor: cursor.optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d{0,14}$/u)
    .transform(Number)
    .optional(),
});
export const commentId = publicPostId;
export const anonymousLabel = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('post_author') }),
  z.strictObject({ kind: z.literal('alias'), number: z.int().min(1) }),
]);
const commentFields = z.strictObject({
  id: commentId,
  postId: publicPostId,
  parentId: commentId.nullable(),
  replyToId: commentId.nullable(),
  body: z.string(),
  createdAt: dateTime,
  anonymous: z.boolean(),
  author: postAuthor.nullable(),
  anonymousLabel: anonymousLabel.nullable(),
  mine: z.boolean(),
  removed: z.boolean(),
  replyCount: z.int().nonnegative(),
  mentions: z.array(mentionItem).min(1).optional(),
});
export const commentItem = commentFields.refine((item) => {
  const id = item.anonymous ? confessionId : postId;
  if (!id.safeParse(item.id).success) return false;
  if (item.removed)
    return (
      item.body === '' &&
      item.author === null &&
      item.anonymousLabel === null &&
      !item.mine &&
      item.mentions === undefined
    );
  return item.anonymous
    ? item.author === null && item.anonymousLabel !== null
    : item.author !== null && item.anonymousLabel === null;
});
export const commentPage = page(commentItem);
export const commentQuery = feedQuery;
export const commentParams = z.strictObject({ id: commentId });
export const newComment = z.strictObject({
  body: z.string().trim().min(1),
  anonymous: z.boolean(),
  parentId: commentId.optional(),
});
export const internalNewComment = newComment.extend({
  displayName: postAuthor.shape.displayName.optional(),
});
export const adminPostQuery = z.strictObject({
  cursor: cursor.optional(),
  status: postStatus.optional(),
});
export const adminUserQuery = z.strictObject({
  cursor: cursor.optional(),
  q: z.string().trim().max(254).optional(),
});
export const adminUserPage = page(
  z.strictObject({
    ...postAuthor.shape,
    email: z.string().min(1),
    createdAt: dateTime,
    systemAdmin: z.boolean(),
    disabled: z.boolean(),
  }),
);
export const identityMe = postAuthor.extend({
  ...academicFields,
  systemAdmin: z.boolean(),
  emailDeliveryIssue: z.literal(true).optional(),
});
export const identityAdminAccess = z.strictObject({
  systemAdmin: z.boolean(),
  verified: z.boolean(),
  freshMfa: z.boolean().optional(),
});
const count = z.int().nonnegative();
export const adminUserCount = z.strictObject({ users: count });
export const adminPostCounts = z.strictObject({
  posts: count,
  postsToday: count,
  hiddenPosts: count,
});
export const adminStats = adminUserCount.extend(adminPostCounts.shape);

export const p1Problems = {
  'p1.invalid_request': 400,
  'p1.invalid_session': 401,
  'p1.forbidden': 403,
  'p1.reauth_required': 403,
  'p1.not_found': 404,
  'p1.conflict': 409,
  'p1.export_rate_limited': 429,
  'gateway.act_as_forbidden': 403,
  'moderation.unknown_version': 409,
  'moderation.report_rate_limited': 429,
  'moderation.appeal_closed': 409,
  'p1.unavailable': 503,
} as const;
export type P1ProblemCode = keyof typeof p1Problems;
export function p1Failure(code: P1ProblemCode) {
  const status = p1Problems[code];
  return { type: 'about:blank', title: code, status, code };
}
export const p1Problem = z
  .strictObject({
    type: z.literal('about:blank'),
    title: z.string(),
    status: z.int(),
    code: z.enum(Object.keys(p1Problems) as P1ProblemCode[]),
  })
  .refine(({ status, code }) => status === p1Problems[code]);

export function internal<
  const Target extends 'identity' | 'content' | 'community',
  const Method extends 'GET' | 'PUT' | 'POST' | 'PATCH' | 'DELETE',
  const Path extends `/internal/${string}`,
  const Permission extends
    'OWN_SESSION' | 'SYSTEM_ADMIN' | 'SERVICE' | 'PUBLIC',
>(target: Target, method: Method, path: Path, permission: Permission) {
  return {
    target,
    method,
    path,
    permission,
    callers: permission === 'SERVICE' ? ['gateway', 'content'] : ['gateway'],
  } as const;
}

export const reactionKind = z.string().regex(/^[a-z][a-z_]{0,31}$/u);
export const reactionTarget = z.enum(['post', 'comment']);
export const setReaction = z.strictObject({ kind: reactionKind });
export const reactionSummary = z
  .strictObject({
    target: reactionTarget,
    id: publicPostId,
    counts: z.record(reactionKind, z.int().positive()),
    total: z.int().nonnegative(),
    mine: reactionKind.nullable(),
  })
  .refine(
    ({ counts, total, mine }) =>
      total === Object.values(counts).reduce((sum, count) => sum + count, 0) &&
      (mine === null || (counts[mine] ?? 0) >= 1),
  );

const reactionIds = z
  .string()
  .transform((value) => value.split(','))
  .pipe(
    z
      .array(publicPostId)
      .min(1)
      .max(100)
      .refine(
        (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
      ),
  );

export const reactionQuery = z
  .strictObject({
    posts: reactionIds.optional(),
    comments: reactionIds.optional(),
  })
  .refine(
    ({ posts, comments }) => posts !== undefined || comments !== undefined,
  );

export const reactionSummaries = z.strictObject({
  items: z.array(reactionSummary),
});

export const p1Routes = {
  guestPostPreview: {
    ...internal(
      'content',
      'GET',
      '/internal/v1/content/guest-posts/:id',
      'SERVICE',
    ),
    callers: ['gateway'],
  },
  guestProfilePosts: {
    ...internal(
      'content',
      'GET',
      '/internal/v1/content/guest-profiles/:id/posts',
      'SERVICE',
    ),
    callers: ['gateway'],
  },
  profilePosts: internal(
    'content',
    'GET',
    '/internal/v1/content/profiles/:handle/posts',
    'OWN_SESSION',
  ),
  hashtagFeed: internal(
    'content',
    'GET',
    '/internal/v1/content/hashtags/:tag/posts',
    'OWN_SESSION',
  ),
  trendingHashtags: internal(
    'content',
    'GET',
    '/internal/v1/content/schools/:schoolId/hashtags/trending',
    'OWN_SESSION',
  ),
  savedPosts: internal(
    'content',
    'GET',
    '/internal/v1/content/saved-posts',
    'OWN_SESSION',
  ),
  savePost: internal(
    'content',
    'PUT',
    '/internal/v1/content/posts/:id/saved',
    'OWN_SESSION',
  ),
  unsavePost: internal(
    'content',
    'DELETE',
    '/internal/v1/content/posts/:id/saved',
    'OWN_SESSION',
  ),
  searchPosts: internal(
    'content',
    'GET',
    '/internal/v1/content/search/posts',
    'OWN_SESSION',
  ),
  setPostReaction: internal(
    'content',
    'PUT',
    '/internal/v1/content/posts/:id/reaction',
    'OWN_SESSION',
  ),
  clearPostReaction: internal(
    'content',
    'DELETE',
    '/internal/v1/content/posts/:id/reaction',
    'OWN_SESSION',
  ),
  setCommentReaction: internal(
    'content',
    'PUT',
    '/internal/v1/content/comments/:id/reaction',
    'OWN_SESSION',
  ),
  clearCommentReaction: internal(
    'content',
    'DELETE',
    '/internal/v1/content/comments/:id/reaction',
    'OWN_SESSION',
  ),
  reactions: internal(
    'content',
    'GET',
    '/internal/v1/content/reactions',
    'OWN_SESSION',
  ),
  comments: internal(
    'content',
    'GET',
    '/internal/v1/content/posts/:id/comments',
    'OWN_SESSION',
  ),
  createComment: internal(
    'content',
    'POST',
    '/internal/v1/content/posts/:id/comments',
    'OWN_SESSION',
  ),
  commentReplies: internal(
    'content',
    'GET',
    '/internal/v1/content/comments/:id/replies',
    'OWN_SESSION',
  ),
  editComment: internal(
    'content',
    'PATCH',
    '/internal/v1/content/comments/:id',
    'OWN_SESSION',
  ),
  deleteComment: internal(
    'content',
    'DELETE',
    '/internal/v1/content/comments/:id',
    'OWN_SESSION',
  ),
  hideComment: internal(
    'content',
    'POST',
    '/internal/v1/admin/comments/:id/hide',
    'SYSTEM_ADMIN',
  ),
  restoreComment: internal(
    'content',
    'POST',
    '/internal/v1/admin/comments/:id/restore',
    'SYSTEM_ADMIN',
  ),
  feed: internal('content', 'GET', '/internal/v1/content/feed', 'OWN_SESSION'),
  readPost: internal(
    'content',
    'GET',
    '/internal/v1/content/posts/:id',
    'OWN_SESSION',
  ),
  createPost: {
    ...internal('content', 'POST', '/internal/v1/content/posts', 'OWN_SESSION'),
    actAs: true,
  },
  editPost: {
    ...internal(
      'content',
      'PATCH',
      '/internal/v1/content/posts/:id',
      'OWN_SESSION',
    ),
    actAs: true,
  },
  deletePost: internal(
    'content',
    'DELETE',
    '/internal/v1/content/posts/:id',
    'OWN_SESSION',
  ),
  deletePagePost: {
    ...internal(
      'content',
      'DELETE',
      '/internal/v1/content/posts/:id/acting-account',
      'OWN_SESSION',
    ),
    actAs: true,
  },
  posts: internal('content', 'GET', '/internal/v1/admin/posts', 'SYSTEM_ADMIN'),
  hide: internal(
    'content',
    'POST',
    '/internal/v1/admin/posts/:id/hide',
    'SYSTEM_ADMIN',
  ),
  restore: internal(
    'content',
    'POST',
    '/internal/v1/admin/posts/:id/restore',
    'SYSTEM_ADMIN',
  ),
  postCounts: internal(
    'content',
    'GET',
    '/internal/v1/admin/post-counts',
    'SYSTEM_ADMIN',
  ),
  me: internal('identity', 'GET', '/internal/v1/identity/me', 'OWN_SESSION'),
  exportState: internal(
    'identity',
    'GET',
    '/internal/v1/identity/me/exports',
    'OWN_SESSION',
  ),
  requestExport: internal(
    'identity',
    'POST',
    '/internal/v1/identity/me/exports',
    'OWN_SESSION',
  ),
  exportDownload: internal(
    'identity',
    'GET',
    '/internal/v1/identity/me/exports/:id/download',
    'OWN_SESSION',
  ),
  erasure: internal(
    'identity',
    'GET',
    '/internal/v1/identity/me/erasure',
    'OWN_SESSION',
  ),
  requestErasure: internal(
    'identity',
    'POST',
    '/internal/v1/identity/me/erasure',
    'OWN_SESSION',
  ),
  cancelErasure: internal(
    'identity',
    'DELETE',
    '/internal/v1/identity/me/erasure',
    'OWN_SESSION',
  ),
  preferences: internal(
    'identity',
    'GET',
    '/internal/v1/identity/me/preferences',
    'OWN_SESSION',
  ),
  updatePreferences: internal(
    'identity',
    'PUT',
    '/internal/v1/identity/me/preferences',
    'OWN_SESSION',
  ),
  adminAccess: {
    ...internal('identity', 'GET', '/internal/v1/admin/access', 'OWN_SESSION'),
    callers: ['gateway', 'settings', 'moderation'],
  },
  users: internal(
    'identity',
    'GET',
    '/internal/v1/admin/users',
    'SYSTEM_ADMIN',
  ),
  userCount: internal(
    'identity',
    'GET',
    '/internal/v1/admin/user-count',
    'SYSTEM_ADMIN',
  ),
  revokeSessions: internal(
    'identity',
    'POST',
    '/internal/v1/admin/users/:id/revoke-sessions',
    'SYSTEM_ADMIN',
  ),
} as const;

export const p1Paths = {
  profilePosts: '/api/content/profiles/:handle/posts',
  hashtagFeed: '/api/content/hashtags/:tag/posts',
  trendingHashtags: '/api/content/schools/:schoolId/hashtags/trending',
  savedPosts: '/api/content/saved-posts',
  savedPost: '/api/content/posts/:id/saved',
  searchPosts: '/api/content/search/posts',
  postReaction: '/api/content/posts/:id/reaction',
  commentReaction: '/api/content/comments/:id/reaction',
  reactions: '/api/content/reactions',
  comments: '/api/content/posts/:id/comments',
  commentReplies: '/api/content/comments/:id/replies',
  editComment: '/api/content/comments/:id',
  deleteComment: '/api/content/comments/:id',
  hideComment: '/api/admin/comments/:id/hide',
  restoreComment: '/api/admin/comments/:id/restore',
  feed: '/api/content/feed',
  createPost: '/api/content/posts',
  readPost: '/api/content/posts/:id',
  editPost: '/api/content/posts/:id',
  deletePost: '/api/content/posts/:id',
  posts: '/api/admin/posts',
  hide: '/api/admin/posts/:id/hide',
  restore: '/api/admin/posts/:id/restore',
  stats: '/api/admin/stats',
  me: '/api/identity/me',
  erasure: '/api/identity/me/erasure',
  exportState: '/api/identity/me/exports',
  exportDownload: '/api/identity/me/exports/:id/download',
  preferences: '/api/identity/me/preferences',
  users: '/api/admin/users',
  revokeSessions: '/api/admin/users/:id/revoke-sessions',
} as const;
