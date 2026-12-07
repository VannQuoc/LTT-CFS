import {
  adminPostPage,
  adminPostQuery,
  adminPostCounts,
  feedPage,
  feedQuery,
  internalNewPost,
  p1Routes,
  postItem,
  postParams,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { contentRoute, failure } from '../../../internal-route.js';
import type { ContentRouteAuth } from '../../../internal-route.js';
import {
  InvalidPostMedia,
  listPage,
  publicPost,
} from '../application/posts.js';
import type { PostStore } from '../application/posts.js';
import type { createCursorCodec } from './cursor.js';

const feedPurpose = 'feed.v1';

export function registerPostRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  {
    store,
    cursors,
    verifyService,
    verifyAccess,
    limits,
    confessionsEnabled,
  }: ContentRouteAuth & {
    store: PostStore;
    cursors: ReturnType<typeof createCursorCodec>;
    limits(): { maxBody: number; pageSize: number; maxPageSize: number };
    confessionsEnabled(): boolean;
  },
) {
  const route = contentRoute(server, { verifyService, verifyAccess });

  route(p1Routes.createPost, async (actor, request, reply) => {
    const input = internalNewPost.safeParse(request.body);
    if (!input.success || [...input.data.body].length > limits().maxBody)
      return failure(reply, 'p1.invalid_request');
    const { anonymous, displayName } = input.data;
    if (anonymous && !confessionsEnabled())
      return failure(reply, 'p1.forbidden');
    if (!anonymous && !displayName) return failure(reply, 'p1.invalid_request');
    try {
      const post = await store.create(
        actor,
        input.data,
        anonymous ? null : (displayName ?? null),
      );
      return reply.code(201).send(postItem.parse(publicPost(post)));
    } catch (error) {
      if (error instanceof InvalidPostMedia)
        return failure(reply, 'p1.invalid_request');
      throw error;
    }
  });

  route(p1Routes.feed, async (actor, request, reply) => {
    const query = feedQuery.safeParse(request.query);
    if (!query.success) return failure(reply, 'p1.invalid_request');
    const cursor = cursors.decode(query.data.cursor, feedPurpose);
    const { pageSize, maxPageSize } = limits();
    const limit = query.data.limit ?? Math.min(pageSize, maxPageSize);
    if (cursor === null || limit > maxPageSize)
      return failure(reply, 'p1.invalid_request');
    const page = await listPage(store, actor, cursor, limit, 'visible');
    return feedPage.parse({
      nextCursor: cursors.encode(page.next, feedPurpose),
      items: page.items.map(publicPost),
    });
  });

  route(p1Routes.posts, async (actor, request, reply) => {
    const query = adminPostQuery.safeParse(request.query);
    if (!query.success) return failure(reply, 'p1.invalid_request');
    const purpose = 'admin-posts.v1:' + (query.data.status ?? 'all');
    const cursor = cursors.decode(query.data.cursor, purpose);
    if (cursor === null) return failure(reply, 'p1.invalid_request');
    const { pageSize, maxPageSize } = limits();
    const page = await listPage(
      store,
      actor,
      cursor,
      Math.min(pageSize, maxPageSize),
      query.data.status,
    );
    return adminPostPage.parse({
      nextCursor: cursors.encode(page.next, purpose),
      items: page.items.map((post) => ({
        ...publicPost(post),
        status: post.status,
      })),
    });
  });

  for (const definition of [
    p1Routes.deletePost,
    p1Routes.hide,
    p1Routes.restore,
  ]) {
    route(definition, async (actor, request, reply) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const { id } = params.data;
      const updated =
        definition === p1Routes.deletePost
          ? await store.remove(actor, id)
          : await store.moderate(actor, id, definition === p1Routes.hide);
      return updated ? reply.code(204).send() : failure(reply, 'p1.not_found');
    });
  }

  route(p1Routes.postCounts, async () =>
    adminPostCounts.parse(await store.counts()),
  );
}
