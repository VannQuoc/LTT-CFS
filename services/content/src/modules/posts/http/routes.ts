import {
  adminPostPage,
  adminPostQuery,
  adminPostCounts,
  editPost,
  feedPage,
  feedQuery,
  internalNewPost,
  p1Routes,
  currentPostItem,
  currentAdminPostItem,
  postId,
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
import type { ManagerLookup } from '../infrastructure/community.js';
import type { PostPlacementLookup } from '../infrastructure/audience.js';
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
    managerLookup,
    placementLookup,
  }: ContentRouteAuth & {
    store: PostStore;
    cursors: ReturnType<typeof createCursorCodec>;
    limits(): { maxBody: number; pageSize: number; maxPageSize: number };
    confessionsEnabled(): boolean;
    managerLookup?: ManagerLookup;
    placementLookup?: PostPlacementLookup;
  },
) {
  const route = contentRoute(server, { verifyService, verifyAccess });

  route(p1Routes.createPost, async (actor, request, reply, actingAccount) => {
    const input = internalNewPost.safeParse(request.body);
    if (!input.success || [...input.data.body].length > limits().maxBody)
      return failure(reply, 'p1.invalid_request');
    const { anonymous } = input.data;
    let { displayName } = input.data;
    if (anonymous && actingAccount) return failure(reply, 'p1.invalid_request');
    if (anonymous && !confessionsEnabled())
      return failure(reply, 'p1.forbidden');
    if (actingAccount) {
      const manager = await managerLookup?.(actor, actingAccount, request.id);
      if (!manager) return failure(reply, 'gateway.act_as_forbidden');
      displayName = manager.displayName;
    }
    if (!anonymous && !displayName) return failure(reply, 'p1.invalid_request');
    try {
      const name = anonymous ? null : (displayName ?? null);
      const placement = await placementLookup?.(
        actor,
        input.data,
        actingAccount,
      );
      if (placementLookup && !placement) return failure(reply, 'p1.forbidden');
      const post = placement
        ? await store.create(actor, input.data, name, actingAccount, placement)
        : actingAccount
          ? await store.create(actor, input.data, name, actingAccount)
          : await store.create(actor, input.data, name);
      return reply.code(201).send(currentPostItem.parse(publicPost(post)));
    } catch (error) {
      if (error instanceof InvalidPostMedia)
        return failure(reply, 'p1.invalid_request');
      throw error;
    }
  });

  route(p1Routes.feed, async (actor, request, reply) => {
    const query = feedQuery.safeParse(request.query);
    if (!query.success) return failure(reply, 'p1.invalid_request');
    const purpose =
      query.data.scope === 'following' ? 'feed.following.v1' : feedPurpose;
    const cursor = cursors.decode(query.data.cursor, purpose);
    const { pageSize, maxPageSize } = limits();
    const limit = query.data.limit ?? Math.min(pageSize, maxPageSize);
    if (cursor === null || limit > maxPageSize)
      return failure(reply, 'p1.invalid_request');
    const page = await listPage(
      store,
      actor,
      cursor,
      limit,
      'visible',
      placementLookup ? true : undefined,
      query.data.scope,
    );
    return feedPage.parse({
      nextCursor: cursors.encode(page.next, purpose),
      items: page.items.map((post) => currentPostItem.parse(publicPost(post))),
    });
  });

  route(p1Routes.readPost, async (actor, request, reply) => {
    const params = postParams.safeParse(request.params);
    if (!params.success) return failure(reply, 'p1.invalid_request');
    const post = await store.read?.(actor, params.data.id);
    if (!post) return failure(reply, 'p1.not_found');
    return currentPostItem.parse(publicPost(post));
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
      placementLookup ? false : undefined,
    );
    return adminPostPage.parse({
      nextCursor: cursors.encode(page.next, purpose),
      items: page.items.map((post) =>
        currentAdminPostItem.parse({
          ...publicPost(post),
          status: post.status,
        }),
      ),
    });
  });

  route(p1Routes.deletePost, async (actor, request, reply) => {
    const params = postParams.safeParse(request.params);
    if (!params.success) return failure(reply, 'p1.invalid_request');
    const removed = await store.remove(actor, params.data.id);
    return removed ? reply.code(204).send() : failure(reply, 'p1.not_found');
  });

  for (const definition of [p1Routes.editPost, p1Routes.deletePagePost]) {
    route(definition, async (actor, request, reply, actingAccount) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const { id } = params.data;
      if (
        (actingAccount && !postId.safeParse(id).success) ||
        (!actingAccount && definition === p1Routes.deletePagePost)
      )
        return failure(reply, 'p1.invalid_request');
      const input =
        definition === p1Routes.editPost
          ? editPost.safeParse(request.body)
          : undefined;
      if (
        input &&
        (!input.success || [...input.data.body].length > limits().maxBody)
      )
        return failure(reply, 'p1.invalid_request');
      if (!actingAccount) {
        if (!input?.success) return failure(reply, 'p1.invalid_request');
        const updated = await store.edit(actor, id, input.data.body);
        return updated
          ? reply.code(204).send()
          : failure(reply, 'p1.not_found');
      }
      const manager = await managerLookup?.(actor, actingAccount, request.id);
      if (!manager) return failure(reply, 'gateway.act_as_forbidden');
      const page = {
        accountId: actingAccount,
        ownOnly: manager.role === 'editor',
      };
      const updated = input?.success
        ? await store.edit(actor, id, input.data.body, page)
        : await store.remove(actor, id, page);
      return updated ? reply.code(204).send() : failure(reply, 'p1.not_found');
    });
  }

  for (const definition of [p1Routes.hide, p1Routes.restore]) {
    route(definition, async (actor, request, reply) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const { id } = params.data;
      const updated = await store.moderate(
        actor,
        id,
        definition === p1Routes.hide,
      );
      return updated ? reply.code(204).send() : failure(reply, 'p1.not_found');
    });
  }

  route(p1Routes.postCounts, async () =>
    adminPostCounts.parse(await store.counts()),
  );
}
