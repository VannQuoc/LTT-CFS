import {
  adminPostPage,
  adminPostQuery,
  adminPostCounts,
  feedPage,
  feedQuery,
  internalNewPost,
  p1Failure,
  p1Routes,
  postItem,
  postParams,
} from '@ltt/contracts';
import type { P1ProblemCode } from '@ltt/contracts';
import type {
  FastifyReply,
  FastifyRequest,
  ServiceDefinition,
} from '@ltt/service-kit';
import { listPage, publicPost } from '../application/posts.js';
import type { PostStore } from '../application/posts.js';
import type { createCursorCodec } from './cursor.js';

const feedPurpose = 'feed.v1';

type Route = Extract<
  (typeof p1Routes)[keyof typeof p1Routes],
  { target: 'content' }
>;

function failure(reply: FastifyReply, code: P1ProblemCode) {
  const body = p1Failure(code);
  return reply.code(body.status).type('application/problem+json').send(body);
}

function singleHeader(request: FastifyRequest, name: string) {
  const values = request.raw.headersDistinct?.[name];
  if (values) return values.length === 1 ? values[0] : undefined;
  const value = request.headers[name];
  return typeof value === 'string' ? value : undefined;
}

export function registerPostRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  {
    store,
    cursors,
    verifyService,
    verifyAccess,
    limits,
    confessionsEnabled,
  }: {
    store: PostStore;
    cursors: ReturnType<typeof createCursorCodec>;
    verifyService(token: string, route: Route): Promise<string | undefined>;
    verifyAccess(token: string): Promise<{ userId: string } | undefined>;
    limits(): { maxBody: number; pageSize: number; maxPageSize: number };
    confessionsEnabled(): boolean;
  },
) {
  function route(
    definition: Route,
    handler: (
      actor: string,
      request: FastifyRequest,
      reply: FastifyReply,
    ) => Promise<unknown>,
  ) {
    server.route({
      method: definition.method,
      url: definition.path,
      exposeHeadRoute: false,
      config: { permission: definition.permission },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          const token = singleHeader(request, 'x-service-token') ?? '';
          if ((await verifyService(token, definition)) !== 'gateway')
            return failure(reply, 'p1.invalid_session');
          const authorization = singleHeader(request, 'authorization') ?? '';
          const access = /^Bearer ([^\s,]+)$/iu.exec(authorization)?.[1];
          const actor = access && (await verifyAccess(access));
          if (!actor) return failure(reply, 'p1.invalid_session');
          // Gateways xác minh quyền và MFA hiện tại trước khi gọi tuyến quản trị.
          return await handler(actor.userId, request, reply);
        } catch {
          return failure(reply, 'p1.unavailable');
        }
      },
    });
  }

  route(p1Routes.createPost, async (actor, request, reply) => {
    const input = internalNewPost.safeParse(request.body);
    if (!input.success || [...input.data.body].length > limits().maxBody)
      return failure(reply, 'p1.invalid_request');
    const { anonymous, displayName } = input.data;
    if (anonymous && !confessionsEnabled())
      return failure(reply, 'p1.forbidden');
    if (!anonymous && !displayName) return failure(reply, 'p1.invalid_request');
    const post = await store.create(
      actor,
      input.data,
      anonymous ? null : (displayName ?? null),
    );
    return reply.code(201).send(postItem.parse(publicPost(post)));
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
