import type {
  Draft,
  Post,
  PostPlacement,
  PostPosition,
  PostStatus,
} from '../domain/post.js';

export class InvalidPostMedia extends Error {}

export type PagePostWrite = { accountId: string; ownOnly: boolean };

export interface PostStore {
  listFollowing?(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
  ): Promise<{ post: Post; position: PostPosition }[]>;
  create(
    actor: string,
    post: Draft,
    displayName: string | null,
    accountId?: string,
    placement?: PostPlacement,
  ): Promise<Post>;
  read?(actor: string, id: string): Promise<Post | undefined>;
  edit(
    actor: string,
    id: string,
    body: string,
    page?: PagePostWrite,
  ): Promise<boolean>;
  list(
    actor: string,
    cursor: PostPosition | undefined,
    limit: number,
    status?: PostStatus,
    viewerScoped?: boolean,
  ): Promise<{ post: Post; position: PostPosition }[]>;
  remove(actor: string, id: string, page?: PagePostWrite): Promise<boolean>;
  moderate(actor: string, id: string, hidden: boolean): Promise<boolean>;
  counts(): Promise<{ posts: number; postsToday: number; hiddenPosts: number }>;
}

export function publicPost(post: Post) {
  return {
    id: post.id,
    body: post.body,
    createdAt: post.createdAt,
    ...(!post.anonymous && post.expiresAt && { expiresAt: post.expiresAt }),
    anonymous: post.anonymous,
    author: post.anonymous ? null : post.author,
    mine: post.mine,
    ...(post.saved !== undefined && { saved: post.saved }),
    ...(post.commentCount !== undefined && { commentCount: post.commentCount }),
    ...(post.confessionNumber !== undefined && {
      confessionNumber: post.confessionNumber,
    }),
    ...(post.audience && { audience: post.audience }),
    ...(post.mentions?.length && { mentions: post.mentions }),
    ...(post.hashtags?.length && { hashtags: post.hashtags }),
    ...(post.mediaIds?.length && { mediaIds: post.mediaIds }),
  };
}

export async function listPage(
  store: PostStore,
  actor: string,
  cursor: PostPosition | undefined,
  limit: number,
  status?: PostStatus,
  viewerScoped?: boolean,
  scope?: 'for_you' | 'following',
) {
  const rows =
    scope === 'following'
      ? ((await store.listFollowing?.(actor, cursor, limit + 1)) ?? [])
      : viewerScoped === undefined
        ? await store.list(actor, cursor, limit + 1, status)
        : await store.list(actor, cursor, limit + 1, status, viewerScoped);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map(({ post }) => post),
    next: rows.length > limit ? last?.position : undefined,
  };
}
