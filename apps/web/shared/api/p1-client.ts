import { z } from 'zod';

// Hợp đồng tạm của docs/api/p1-slice.md. Đổi schema tại đây khi contracts có DTO.
const postFields = {
  id: z.string().min(1),
  body: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  mine: z.boolean(),
};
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
const me = z.object({
  displayName: z.string().optional(),
  systemAdmin: z.boolean().optional(),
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
export type AdminPost = z.output<typeof adminPost>;
export type AdminStatus = z.output<typeof adminStatus>;
export type AdminUser = z.output<typeof adminUser>;
export type Account = z.output<typeof me>;
export type AdminStats = z.output<typeof stats>;
export type CreatePost = { body: string; anonymous: boolean };
export type Page<T> = { items: T[]; nextCursor: string | null };

export class P1Error extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super('Yêu cầu chưa hoàn tất');
  }
}

export function createP1Client(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  async function send(path: string, init: RequestInit = {}) {
    const token = accessToken();
    if (!token) throw new P1Error(401);
    const headers = new Headers(init.headers);
    headers.set('authorization', 'Bearer ' + token);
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
  ) {
    const response = await send(path, init);
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new P1Error(response.status, 'invalid_response');
    return parsed.data;
  }

  function page<T>(
    path: string,
    item: z.ZodType<T>,
    cursor?: string,
    filters: Record<string, string> = {},
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams(filters);
    if (cursor) query.set('cursor', cursor);
    const search = query.toString();
    return read(
      path + (search ? '?' + search : ''),
      z.object({ items: z.array(item), nextCursor: z.string().nullable() }),
      { signal },
    );
  }

  async function action(path: string, method = 'POST') {
    const response = await send(path, { method });
    if (response.status !== 204)
      throw new P1Error(response.status, 'invalid_response');
  }

  return {
    me: (signal?: AbortSignal) => read('/identity/me', me, { signal }),
    feed: (cursor?: string, signal?: AbortSignal) =>
      page('/content/feed', post, cursor, {}, signal),
    createPost: (body: CreatePost) =>
      read('/content/posts', post, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    deletePost: (id: string) =>
      action('/content/posts/' + encodeURIComponent(id), 'DELETE'),
    stats: (signal?: AbortSignal) => read('/admin/stats', stats, { signal }),
    adminPosts: (status: AdminStatus, cursor?: string, signal?: AbortSignal) =>
      page('/admin/posts', adminPost, cursor, { status }, signal),
    setPostStatus: (id: string, status: AdminStatus) =>
      action(
        '/admin/posts/' +
          encodeURIComponent(id) +
          (status === 'hidden' ? '/hide' : '/restore'),
      ),
    adminUsers: (q: string, cursor?: string, signal?: AbortSignal) =>
      page('/admin/users', adminUser, cursor, q ? { q } : {}, signal),
    revokeSessions: (id: string) =>
      action('/admin/users/' + encodeURIComponent(id) + '/revoke-sessions'),
  };
}
