import type { Draft, Post, PostPosition, PostStatus } from '../domain/post.js';

export class InvalidPostMedia extends Error {}

export type PagePostWrite = { accountId: string; ownOnly: boolean };

export interface PostStore {
  create(
    actor: string,
    post: Draft,
    displayName: string | null,
    accountId?: string,
  ): Promise<Post>;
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
    anonymous: post.anonymous,
    author: post.anonymous ? null : post.author,
    mine: post.mine,
    ...(post.mentions?.length && { mentions: post.mentions }),
    ...(post.mediaIds?.length && { mediaIds: post.mediaIds }),
  };
}

export async function listPage(
  store: PostStore,
  actor: string,
  cursor: PostPosition | undefined,
  limit: number,
  status?: PostStatus,
) {
  const rows = await store.list(actor, cursor, limit + 1, status);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items: items.map(({ post }) => post),
    next: rows.length > limit ? last?.position : undefined,
  };
}
