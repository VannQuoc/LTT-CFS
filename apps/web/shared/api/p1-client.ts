import { z } from 'zod';

// Schema phía client cho các tuyến trong docs/api (p1-slice, content-audiences,
// content-discovery, profiles-and-guest). Dùng z.object (không strict) để client
// vẫn đọc được khi backend thêm trường mới theo kiểu chỉ thêm, không phá.
const hashtag = z.object({
  key: z.string().min(1),
  display: z.string().min(1),
});
const mention = z.object({
  id: z.string(),
  handle: z.string(),
  displayName: z.string(),
  tokens: z.array(z.string()),
});
const audience = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('public') }),
  z.object({ kind: z.literal('followers') }),
  z.object({
    kind: z.literal('school'),
    schoolId: z.string(),
    spaceId: z.string().optional(),
  }),
  z.object({
    kind: z.enum(['group-public', 'group-members']),
    groupId: z.string(),
    spaceId: z.string().optional(),
  }),
]);
const postFields = {
  id: z.string().min(1),
  body: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  mine: z.boolean().default(false),
  commentCount: z.int().nonnegative().optional(),
  confessionNumber: z.int().positive().optional(),
  audience: audience.optional(),
  hashtags: z.array(hashtag).optional(),
  mentions: z.array(mention).optional(),
  /** Ảnh đính kèm (ID Media), theo thứ tự người đăng chọn. */
  mediaIds: z.array(z.string()).optional(),
  /** Trạng thái đã lưu theo người xem (T13d); thiếu khi server cũ hơn. */
  saved: z.boolean().optional(),
  /** Bài tự xoá (T30): mốc hết hạn; bài ẩn danh có thể không trả. */
  expiresAt: z.iso.datetime({ offset: true }).optional().catch(undefined),
};
// Confession luôn mất dữ liệu tác giả ngay khi parse, kể cả khi server gửi nhầm.
const anonymousPost = z.object({
  ...postFields,
  anonymous: z.literal(true),
  author: z.unknown().transform(() => null),
});
const namedPost = z.object({
  ...postFields,
  anonymous: z.literal(false),
  author: z.object({ id: z.string(), displayName: z.string() }).nullable(),
});
const post = z.discriminatedUnion('anonymous', [anonymousPost, namedPost]);
const adminStatus = z.enum(['visible', 'hidden']);
const adminPost = z.discriminatedUnion('anonymous', [
  anonymousPost.extend({ status: adminStatus }),
  namedPost.extend({ status: adminStatus }),
]);
const anonymousLabel = z
  .discriminatedUnion('kind', [
    z.object({ kind: z.literal('post_author') }),
    z.object({ kind: z.literal('alias'), number: z.int().positive() }),
  ])
  .nullable();
const comment = z
  .object({
    id: z.string().min(1),
    postId: z.string(),
    parentId: z.string().nullable(),
    replyToId: z.string().nullable(),
    body: z.string(),
    createdAt: z.iso.datetime({ offset: true }),
    anonymous: z.boolean(),
    author: z.object({ id: z.string(), displayName: z.string() }).nullable(),
    anonymousLabel,
    mine: z.boolean(),
    removed: z.boolean(),
    replyCount: z.int().nonnegative(),
  })
  .transform((item) => (item.anonymous ? { ...item, author: null } : item));
const reactionSummary = z.object({
  target: z.enum(['post', 'comment']),
  id: z.string(),
  counts: z.record(z.string(), z.int().nonnegative()),
  total: z.int().nonnegative(),
  mine: z.string().nullable(),
});
const me = z.object({
  displayName: z.string().optional(),
  systemAdmin: z.boolean().optional(),
});
const socialLink = z.object({
  platform: z.string(),
  url: z.string(),
  visible: z.boolean(),
});
const profile = z.object({
  id: z.string(),
  type: z.enum(['personal', 'school_page', 'group_page', 'confession_page']),
  handle: z.string(),
  displayName: z.string(),
  bio: z.string(),
  schoolId: z.string().nullable(),
  socialLinks: z.array(socialLink).optional(),
  // Ảnh hồ sơ (PR #45). Thiếu khi server cũ hơn.
  avatarMediaId: z.string().nullable().optional(),
  bannerMediaId: z.string().nullable().optional(),
  // Khối, khoá, lớp (Community A2). Người khác chỉ nhận khi chủ hồ sơ cho phép.
  grade: z.int().nullable().optional().catch(undefined),
  cohort: z.string().nullable().optional().catch(undefined),
  class: z
    .object({ id: z.string(), name: z.string() })
    .nullable()
    .optional()
    .catch(undefined),
});
// Khối, khoá, lớp của chính mình (Community A2, docs/api/community.md).
const academicClass = z.object({ id: z.string(), name: z.string() });
const academic = z.object({
  grade: z.int().nullable(),
  cohort: z.string().nullable(),
  class: academicClass.nullable(),
  pendingClassId: z.string().nullable().optional(),
});
const schoolClass = academicClass.extend({ grade: z.int().nullable() });
const myProfile = profile.extend({
  handleChangedAt: z.iso.datetime({ offset: true }).nullable(),
});
const counts = z.object({
  followers: z.int().nonnegative(),
  following: z.int().nonnegative(),
});
const relation = z.object({
  accountId: z.string(),
  following: z.enum(['none', 'pending', 'active']),
  followsMe: z.boolean(),
  friend: z.enum(['none', 'outgoing', 'incoming', 'friends']),
  blocked: z.boolean(),
  muted: z.boolean(),
});
const accountHit = z.object({
  id: z.string(),
  handle: z.string(),
  displayName: z.string(),
});
const membership = z.object({
  id: z.string(),
  type: z.enum(['school', 'grade', 'class', 'club', 'custom']),
  name: z.string(),
  roleNames: z.array(z.string()).default([]),
  canPost: z.boolean(),
  canPostAnonymously: z.boolean(),
});
const trending = z.array(hashtag.extend({ count: z.int().positive() }));
const searchPost = z.discriminatedUnion('anonymous', [
  anonymousPost.omit({ mine: true, mentions: true }),
  namedPost.omit({ mine: true, mentions: true }),
]);
const guestShare = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
});
const stats = z.object({
  users: z.int().nonnegative(),
  posts: z.int().nonnegative(),
  postsToday: z.int().nonnegative(),
  hiddenPosts: z.int().nonnegative(),
});
const adminUser = z.object({
  id: z.string(),
  displayName: z.string(),
  email: z.email(),
  createdAt: z.iso.datetime({ offset: true }),
  systemAdmin: z.boolean(),
  disabled: z.boolean(),
});
const problem = z.object({ code: z.string() });

export type PostItem = z.output<typeof post>;
export type PostAudience = z.output<typeof audience>;
export type Hashtag = z.output<typeof hashtag>;
export type Mention = z.output<typeof mention>;
export type CommentItem = z.output<typeof comment>;
export type ReactionSummary = z.output<typeof reactionSummary>;
// Phạm vi quản lý (docs/api/admin-settings.md): trường, nhóm có quyền quản lý
// và các trang (acc lớp, trang trường…) mình được đăng thay.
const managedGroup = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  flags: z.array(z.string()),
});
const managedAccount = z.object({
  id: z.string(),
  type: z.string(),
  name: z.string(),
  role: z.string(),
});
const managementPage = z.object({
  schools: z.array(managedGroup),
  groups: z.array(managedGroup),
  accounts: z.array(managedAccount),
  nextCursor: z.string().nullable(),
});
export type ManagedGroup = z.output<typeof managedGroup>;
export type ManagedAccount = z.output<typeof managedAccount>;
export type ManagementScopes = Omit<
  z.output<typeof managementPage>,
  'nextCursor'
>;
export const actAsHeader = 'x-act-as';
export type AdminPost = z.output<typeof adminPost>;
export type AdminStatus = z.output<typeof adminStatus>;
export type AdminUser = z.output<typeof adminUser>;
export type Account = z.output<typeof me>;
export type AdminStats = z.output<typeof stats>;
export type Profile = z.output<typeof profile>;
export type MyProfile = z.output<typeof myProfile>;
export type ProfileCounts = z.output<typeof counts>;
export type Relation = z.output<typeof relation>;
export type AccountHit = z.output<typeof accountHit>;
export type Membership = z.output<typeof membership>;
export type TrendingHashtag = z.output<typeof trending>[number];
export type SearchPost = z.output<typeof searchPost>;
export type GuestShare = z.output<typeof guestShare>;
export type ShareTarget =
  | { kind: 'profile' | 'post'; id: string }
  | { kind: 'place'; id: string; schoolId: string };
export { profile as profileSchema };
export type Academic = z.output<typeof academic>;
export type SchoolClass = z.output<typeof schoolClass>;
export type AcademicChoice = {
  schoolId: string;
  grade?: 10 | 11 | 12;
  classId?: string;
  className?: string;
};
export type CreatePost = {
  body: string;
  anonymous: boolean;
  audience?: PostAudience;
  /** Ảnh đã tải xong (trạng thái `ready`), tối đa 10. */
  mediaIds?: string[];
  /** Bài tự xoá (T30); số giờ của từng mức do registry quy định. */
  expiry?: PostExpiry;
};
export const postExpiries = ['hour', 'day', 'three_days', 'week'] as const;
export type PostExpiry = (typeof postExpiries)[number];
export type CreateComment = {
  body: string;
  anonymous: boolean;
  parentId?: string;
};
export type Page<T> = { items: T[]; nextCursor: string | null };

export class P1Error extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Yêu cầu chưa hoàn tất');
  }
}

export const segment = encodeURIComponent;
export const json = (body: unknown, method = 'POST'): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Gọi gateway kèm access token trong bộ nhớ; dùng chung cho mọi client P1. */
export function createGatewayRequest(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  /** `open`: đường công khai (cờ PUBLIC), gọi được khi chưa đăng nhập. */
  async function send(path: string, init: RequestInit = {}, open = false) {
    const token = accessToken();
    if (!token && !open) throw new P1Error(401);
    const headers = new Headers(init.headers);
    if (token) headers.set('authorization', 'Bearer ' + token);
    const response = await request('/api' + path, {
      ...init,
      headers,
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!response.ok) {
      const parsed = problem.safeParse(await response.json().catch(() => null));
      throw new P1Error(response.status, parsed.data?.code);
    }
    return response;
  }

  async function read<T>(
    path: string,
    schema: z.ZodType<T>,
    init?: RequestInit,
    open = false,
  ) {
    const response = await send(path, init, open);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new P1Error(response.status, 'invalid_response');
    return parsed.data;
  }

  function withQuery(path: string, query: Record<string, string | undefined>) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (value !== undefined && value !== '') search.set(key, value);
    const text = search.toString();
    return path + (text ? '?' + text : '');
  }

  return { send, read, withQuery };
}

export function createP1Client(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { send, read, withQuery } = createGatewayRequest(request, accessToken);

  function page<T>(
    path: string,
    item: z.ZodType<T>,
    cursor?: string,
    filters: Record<string, string> = {},
    signal?: AbortSignal,
  ) {
    return read(
      withQuery(path, { ...filters, cursor }),
      z.object({ items: z.array(item), nextCursor: z.string().nullable() }),
      { signal },
    );
  }

  async function action(path: string, method = 'POST') {
    const response = await send(path, { method });
    if (response.status !== 204)
      throw new P1Error(response.status, 'invalid_response');
  }

  const postPath = (id: string) => '/content/posts/' + segment(id);

  return {
    me: (signal?: AbortSignal) => read('/identity/me', me, { signal }),

    // Bài viết và confession
    feed: (cursor?: string, signal?: AbortSignal) =>
      page('/content/feed', post, cursor, {}, signal),
    /**
     * Bài có tên của người mình theo dõi và bạn bè (`scope=following`). Server luôn
     * loại confession khỏi tab này để không suy ra được tác giả.
     */
    followingFeed: (cursor?: string, signal?: AbortSignal) =>
      page('/content/feed', post, cursor, { scope: 'following' }, signal),
    post: (id: string, signal?: AbortSignal) =>
      read(postPath(id), post, { signal }),
    /** `actAs`: đăng thay một trang mình quản lý; chỉ cho bài không ẩn danh. */
    createPost: (body: CreatePost, actAs?: string) => {
      const init = json(body);
      if (actAs)
        init.headers = {
          'content-type': 'application/json',
          [actAsHeader]: actAs,
        };
      return read('/content/posts', post, init);
    },
    deletePost: (id: string) => action(postPath(id), 'DELETE'),
    hashtagPosts: (tag: string, cursor?: string, signal?: AbortSignal) =>
      page(
        '/content/hashtags/' + segment(tag) + '/posts',
        post,
        cursor,
        {},
        signal,
      ),
    trendingHashtags: (schoolId: string, signal?: AbortSignal) =>
      read(
        '/content/schools/' + segment(schoolId) + '/hashtags/trending',
        trending,
        { signal },
      ),
    profilePosts: (handle: string, cursor?: string, signal?: AbortSignal) =>
      page(
        '/content/profiles/' + segment(handle) + '/posts',
        post,
        cursor,
        {},
        signal,
      ),
    savedPosts: (cursor?: string, signal?: AbortSignal) =>
      page('/content/saved-posts', post, cursor, {}, signal),
    savePost: (id: string) => action(postPath(id) + '/saved', 'PUT'),
    unsavePost: (id: string) => action(postPath(id) + '/saved', 'DELETE'),
    searchPosts: (q: string, signal?: AbortSignal) =>
      read(withQuery('/content/search/posts', { q }), z.array(searchPost), {
        signal,
      }),

    // Bình luận
    comments: (postId: string, cursor?: string, signal?: AbortSignal) =>
      page(postPath(postId) + '/comments', comment, cursor, {}, signal),
    replies: (commentId: string, cursor?: string, signal?: AbortSignal) =>
      page(
        '/content/comments/' + segment(commentId) + '/replies',
        comment,
        cursor,
        {},
        signal,
      ),
    createComment: (postId: string, body: CreateComment) =>
      read(postPath(postId) + '/comments', comment, json(body)),
    deleteComment: (id: string) =>
      action('/content/comments/' + segment(id), 'DELETE'),

    // Cảm xúc
    reactions: (posts: string[], signal?: AbortSignal) =>
      read(
        withQuery('/content/reactions', { posts: posts.join(',') }),
        z.object({ items: z.array(reactionSummary) }),
        { signal },
      ).then(({ items }) => items),
    setReaction: (id: string, kind: string) =>
      read(postPath(id) + '/reaction', reactionSummary, json({ kind }, 'PUT')),
    clearReaction: (id: string) =>
      read(postPath(id) + '/reaction', reactionSummary, { method: 'DELETE' }),

    // Hồ sơ và quan hệ
    /** Trường và nhóm của tôi kèm quyền đăng (docs/api/community.md, T13d). */
    myMemberships: (after?: string, signal?: AbortSignal) =>
      read(
        withQuery('/community/me/memberships', { after }),
        z.object({
          items: z.array(membership),
          nextCursor: z.string().nullable(),
        }),
        { signal },
      ),
    myAcademic: (signal?: AbortSignal) =>
      read('/community/me/academic', academic, { signal }),
    /** Chọn lớp: gửi một trong `classId`/`className`; mặc định phải chờ lớp duyệt. */
    changeAcademic: (body: AcademicChoice) =>
      read('/community/me/academic', academic, json(body, 'PUT')),
    /** Trường đang mở đăng ký (Community A8, công khai). 404 khi chưa bật. */
    signupSchools: (signal?: AbortSignal) =>
      read(
        '/community/schools/signup',
        z.object({
          items: z.array(z.object({ id: z.string(), name: z.string() })),
        }),
        { signal },
        true,
      ),
    schoolClasses: (schoolId: string, cursor?: string, signal?: AbortSignal) =>
      read(
        withQuery('/community/schools/' + segment(schoolId) + '/classes', {
          cursor,
        }),
        z.object({
          items: z.array(schoolClass),
          nextCursor: z.string().nullable(),
        }),
        { signal },
        true,
      ),
    myProfile: (signal?: AbortSignal) =>
      read('/community/me/account', myProfile, { signal }),
    updateMyProfile: (
      body: Partial<
        Pick<
          Profile,
          'handle' | 'displayName' | 'bio' | 'avatarMediaId' | 'bannerMediaId'
        >
      >,
    ) => read('/community/me/account', myProfile, json(body, 'PUT')),
    profile: (handle: string, signal?: AbortSignal) =>
      read('/community/accounts/by-handle/' + segment(handle), profile, {
        signal,
      }),
    profileCounts: (id: string, signal?: AbortSignal) =>
      read('/community/accounts/' + segment(id) + '/counts', counts, {
        signal,
      }),
    relation: (id: string, signal?: AbortSignal) =>
      read(
        withQuery('/community/relations', { accounts: id }),
        z.object({ items: z.array(relation) }),
        { signal },
      ).then(({ items }) => items[0]),
    follow: (id: string) =>
      read(
        '/community/accounts/' + segment(id) + '/follow',
        z.object({ status: z.enum(['active', 'pending']) }),
        { method: 'PUT' },
      ),
    unfollow: (id: string) =>
      action('/community/accounts/' + segment(id) + '/follow', 'DELETE'),
    searchAccounts: (q: string, signal?: AbortSignal) =>
      read(
        withQuery('/community/search/accounts', { q }),
        z.array(accountHit),
        { signal },
      ),
    /** Bạn bè của phiên hiện tại (docs/api community, `/me/friends`). */
    friends: (cursor?: string, signal?: AbortSignal) =>
      read(
        withQuery('/community/me/friends', { cursor }),
        z.object({
          items: z.array(accountHit),
          nextCursor: z.string().nullable(),
        }),
        { signal },
      ),
    /** Link khách xem không cần đăng nhập (F11); 404 khi nội dung không công khai. */
    shareLink: (target: ShareTarget) =>
      read('/community/guest-shares', guestShare, json(target)),

    /** Đọc hết các trang của phạm vi quản lý rồi gộp lại. */
    async managementScopes(signal?: AbortSignal): Promise<ManagementScopes> {
      const all: ManagementScopes = { schools: [], groups: [], accounts: [] };
      let after: string | undefined;
      for (let page = 0; page < 50; page += 1) {
        const result = await read(
          withQuery('/community/me/management-scopes', { after }),
          managementPage,
          { signal },
        );
        all.schools.push(...result.schools);
        all.groups.push(...result.groups);
        all.accounts.push(...result.accounts);
        if (!result.nextCursor || result.nextCursor === after) break;
        after = result.nextCursor;
      }
      return all;
    },

    // Quản trị hệ thống
    stats: (signal?: AbortSignal) => read('/admin/stats', stats, { signal }),
    adminPosts: (status: AdminStatus, cursor?: string, signal?: AbortSignal) =>
      page('/admin/posts', adminPost, cursor, { status }, signal),
    setPostStatus: (id: string, status: AdminStatus) =>
      action(
        '/admin/posts/' +
          segment(id) +
          (status === 'hidden' ? '/hide' : '/restore'),
      ),
    adminUsers: (q: string, cursor?: string, signal?: AbortSignal) =>
      page('/admin/users', adminUser, cursor, q ? { q } : {}, signal),
    revokeSessions: (id: string) =>
      action('/admin/users/' + segment(id) + '/revoke-sessions'),
  };
}

export type P1Client = ReturnType<typeof createP1Client>;
