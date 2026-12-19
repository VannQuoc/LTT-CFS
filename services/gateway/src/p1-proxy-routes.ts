import {
  actingAccountId,
  actAsHeader,
  editPost,
  adminPostCounts,
  adminPostPage,
  adminPostQuery,
  adminStats,
  adminUserCount,
  adminUserPage,
  adminUserParams,
  adminUserQuery,
  appearancePreferences,
  commentItem,
  commentPage,
  commentParams,
  commentQuery,
  erasureEmptyInput,
  erasureState,
  exportDownload,
  exportParams,
  exportState,
  feedPage,
  feedQuery,
  identityMe,
  academicRoutes,
  internalNewComment,
  newComment,
  newPost,
  p1Failure,
  p1Paths,
  p1Routes,
  postItem,
  postId,
  postParams,
  reactionQuery,
  reactionSummaries,
  reactionSummary,
  setReaction,
  hashtagParams,
  handleParams,
  postSearchResults,
  searchQuery,
  searchSchoolParams,
  trendingHashtags,
} from '@ltt/contracts';
import type {
  communityRoutes,
  identityGatewayRoutes,
  settingsHttpRoutes,
  moderationRoutes,
  messagingRoutes,
  realtimeRoutes,
  storyRoutes,
  postOptionsRoute,
  campusRoutes,
  timetableRoutes,
  schoolNewsRoutes,
  basemapRoutes,
  notificationRoutes,
  mediaRoutes,
  emailRoutes,
} from '@ltt/contracts';
import type { FastifyReply, FastifyRequest } from '@ltt/service-kit';
import type { createInternalHttp } from './internal-http.js';

type Upstream = (typeof p1Routes)[keyof typeof p1Routes];
type CommunityUpstream =
  | Exclude<
      (typeof communityRoutes)[keyof typeof communityRoutes],
      { permission: 'SERVICE' }
    >
  | (typeof academicRoutes)[keyof typeof academicRoutes];
type ModerationUpstream =
  (typeof moderationRoutes)[keyof typeof moderationRoutes];
type MessagingUpstream =
  | (typeof messagingRoutes)[keyof typeof messagingRoutes]
  | (typeof realtimeRoutes)[keyof typeof realtimeRoutes]
  | (typeof storyRoutes)[keyof typeof storyRoutes]
  | typeof postOptionsRoute;
type NotificationUpstream =
  (typeof notificationRoutes)[keyof typeof notificationRoutes];
type CampusUpstream =
  | (typeof campusRoutes)[keyof typeof campusRoutes]
  | (typeof timetableRoutes)[keyof typeof timetableRoutes]
  | (typeof schoolNewsRoutes)[keyof typeof schoolNewsRoutes]
  | (typeof basemapRoutes)[keyof typeof basemapRoutes];
type MediaUpstream = (typeof mediaRoutes)[keyof typeof mediaRoutes];
type SettingsUpstream = (typeof settingsHttpRoutes)[number];
type EmailUpstream = (typeof emailRoutes)[
  'webhook' | 'verifyUnsubscribe' | 'unsubscribe'];
type CallOptions = Parameters<ReturnType<typeof createInternalHttp>>[2];
type ProxyDefinition =
  | (typeof identityGatewayRoutes)[keyof typeof identityGatewayRoutes]
  | {
      path: string;
      target: (
        | Upstream
        | CommunityUpstream
        | SettingsUpstream
        | ModerationUpstream
        | MessagingUpstream
        | NotificationUpstream
        | CampusUpstream
        | MediaUpstream
        | EmailUpstream
      )['target'];
      method: (
        | Upstream
        | CommunityUpstream
        | SettingsUpstream
        | ModerationUpstream
        | MessagingUpstream
        | NotificationUpstream
        | CampusUpstream
        | MediaUpstream
        | EmailUpstream
      )['method'];
      spacePermission?: { flag: 'MANAGE_ROLES'; spaceParam: 'spaceId' };
      guest?: boolean;
      route:
        | Upstream
        | CommunityUpstream
        | SettingsUpstream
        | ModerationUpstream
        | MessagingUpstream
        | NotificationUpstream
        | CampusUpstream
        | MediaUpstream
        | EmailUpstream;
    };

export type ExposeRoute = (
  definition: ProxyDefinition,
  handler: (
    request: FastifyRequest,
    reply: FastifyReply,
    send: (
      options?: CallOptions,
      route?: Upstream | EmailUpstream,
    ) => Promise<Response>,
    userId?: string,
  ) => Promise<unknown>,
  p1?: boolean,
  prepare?: (request: FastifyRequest) => CallOptions | Promise<CallOptions>,
  scope?: Parameters<import('@ltt/service-kit').ServiceDefinition['routes']>[0],
  bodyLimit?: number,
) => void;

function invalid(reply: FastifyReply) {
  return reply
    .code(400)
    .type('application/problem+json')
    .send(p1Failure('p1.invalid_request'));
}

function upstreamRoute(path: string, route: Upstream) {
  return { path, target: route.target, method: route.method, route };
}

function emptyInput(request: FastifyRequest) {
  const { 'content-length': length, 'transfer-encoding': encoding } =
    request.headers;
  if (request.method === 'GET' && (encoding || (length && length !== '0')))
    return;
  if (
    erasureEmptyInput.safeParse(request.query).success &&
    erasureEmptyInput.safeParse(request.body === undefined ? {} : request.body)
      .success
  )
    return {};
}

export function registerP1Proxies(
  expose: ExposeRoute,
  call: ReturnType<typeof createInternalHttp>,
) {
  for (const [path, route] of [
    [p1Paths.savedPosts, p1Routes.savedPosts],
    [p1Paths.hashtagFeed, p1Routes.hashtagFeed],
    [p1Paths.profilePosts, p1Routes.profilePosts],
  ] as const) {
    expose(
      upstreamRoute(path, route),
      async (_request, reply, send) => {
        const response = await send();
        return response.ok
          ? reply.send(feedPage.parse(await response.json()))
          : reply;
      },
      true,
      (request) => {
        const query = feedQuery.safeParse(request.query);
        const params =
          route === p1Routes.profilePosts
            ? handleParams.safeParse(request.params)
            : hashtagParams.safeParse(request.params);
        if (
          !query.success ||
          (route !== p1Routes.savedPosts && !params.success) ||
          request.body !== undefined
        )
          return;
        const { cursor, limit } = query.data;
        return {
          ...(params.success && { params: params.data }),
          query: {
            ...(cursor && { cursor }),
            ...(limit !== undefined && { limit: String(limit) }),
          },
        };
      },
    );
  }
  for (const route of [p1Routes.savePost, p1Routes.unsavePost]) {
    expose(
      upstreamRoute(p1Paths.savedPost, route),
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        if (response.status !== 204) {
          await response.body?.cancel();
          throw new Error('Phản hồi cập nhật bài đã lưu không hợp lệ.');
        }
        return reply.code(204).send();
      },
      true,
      (request) => {
        const params = postParams.safeParse(request.params);
        if (params.success && emptyInput(request))
          return { params: params.data };
      },
    );
  }
  expose(
    upstreamRoute(p1Paths.trendingHashtags, p1Routes.trendingHashtags),
    async (_request, reply, send) => {
      const response = await send();
      return response.ok
        ? reply.send(trendingHashtags.parse(await response.json()))
        : reply;
    },
    true,
    (request) => {
      const params = searchSchoolParams.safeParse(request.params);
      if (params.success && emptyInput(request)) return { params: params.data };
    },
  );
  expose(
    upstreamRoute(p1Paths.searchPosts, p1Routes.searchPosts),
    async (_request, reply, send) => {
      const response = await send();
      return response.ok
        ? reply.send(postSearchResults.parse(await response.json()))
        : reply;
    },
    true,
    (request) => {
      const query = searchQuery.safeParse(request.query);
      if (!query.success || request.body !== undefined) return;
      const { q, limit } = query.data;
      return { query: { q, ...(limit && { limit }) } };
    },
  );
  for (const route of [p1Routes.requestExport, p1Routes.exportState]) {
    expose(
      upstreamRoute(p1Paths.exportState, route),
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        return reply
          .header('cache-control', 'private, no-store')
          .send(exportState.parse(await response.json()));
      },
      true,
      emptyInput,
    );
  }
  expose(
    upstreamRoute(p1Paths.exportDownload, p1Routes.exportDownload),
    async (_request, reply, send) => {
      const response = await send();
      if (!response.ok) return reply;
      const { url } = exportDownload.parse(await response.json());
      return reply
        .code(302)
        .header('location', url)
        .header('cache-control', 'private, no-store')
        .header('referrer-policy', 'no-referrer')
        .send();
    },
    true,
    (request) => {
      const params = exportParams.safeParse(request.params);
      if (params.success && emptyInput(request)) return params.data;
    },
  );

  for (const route of [
    p1Routes.erasure,
    p1Routes.requestErasure,
    p1Routes.cancelErasure,
  ]) {
    expose(
      upstreamRoute(p1Paths.erasure, route),
      async (_request, reply, send) => {
        const response = await send();
        if (!response.ok) return reply;
        if (response.status !== 200) {
          await response.body?.cancel();
          throw new Error('Status xoá tài khoản không hợp lệ.');
        }
        return reply.send(erasureState.parse(await response.json()));
      },
      true,
      emptyInput,
    );
  }

  for (const [path, route] of [
    [p1Paths.postReaction, p1Routes.setPostReaction],
    [p1Paths.postReaction, p1Routes.clearPostReaction],
    [p1Paths.commentReaction, p1Routes.setCommentReaction],
    [p1Paths.commentReaction, p1Routes.clearCommentReaction],
  ] as const) {
    expose(
      upstreamRoute(path, route),
      async (request, reply, send) => {
        const params = postParams.safeParse(request.params);
        if (!params.success) return invalid(reply);
        let response: Response;
        if (route.method === 'PUT') {
          const input = setReaction.safeParse(request.body);
          if (!input.success) return invalid(reply);
          response = await send({ id: params.data.id, body: input.data });
        } else {
          response = await send(params.data);
        }
        return response.ok
          ? reply.send(reactionSummary.parse(await response.json()))
          : reply;
      },
      true,
    );
  }

  expose(
    upstreamRoute(p1Paths.reactions, p1Routes.reactions),
    async (request, reply, send) => {
      const query = reactionQuery.safeParse(request.query);
      if (!query.success) return invalid(reply);
      const { posts, comments } = query.data;
      const response = await send({
        query: {
          ...(posts && { posts: posts.join(',') }),
          ...(comments && { comments: comments.join(',') }),
        },
      });
      return response.ok
        ? reply.send(reactionSummaries.parse(await response.json()))
        : reply;
    },
    true,
  );

  for (const [path, route, params] of [
    [p1Paths.comments, p1Routes.comments, postParams],
    [p1Paths.commentReplies, p1Routes.commentReplies, commentParams],
  ] as const) {
    expose(
      upstreamRoute(path, route),
      async (request, reply, send) => {
        const input = params.safeParse(request.params);
        const query = commentQuery.safeParse(request.query);
        if (!input.success || !query.success) return invalid(reply);
        const { cursor, limit } = query.data;
        const response = await send({
          id: input.data.id,
          query: {
            ...(cursor !== undefined && { cursor }),
            ...(limit !== undefined && { limit: String(limit) }),
          },
        });
        return response.ok
          ? reply.send(commentPage.parse(await response.json()))
          : reply;
      },
      true,
    );
  }
  expose(
    upstreamRoute(p1Paths.comments, p1Routes.createComment),
    async (request, reply, send) => {
      const params = postParams.safeParse(request.params);
      const input = newComment.safeParse(request.body);
      if (!params.success || !input.success) return invalid(reply);
      let displayName: string | undefined;
      if (!input.data.anonymous) {
        const me = await send({}, p1Routes.me);
        if (!me.ok) return reply;
        displayName = identityMe.parse(await me.json()).displayName;
      }
      const response = await send({
        id: params.data.id,
        body: internalNewComment.parse({ ...input.data, displayName }),
      });
      if (!response.ok) return reply;
      if (response.status !== 201) {
        await response.body?.cancel();
        throw new Error('Status tạo bình luận không hợp lệ.');
      }
      return reply.code(201).send(commentItem.parse(await response.json()));
    },
    true,
  );
  expose(
    upstreamRoute(p1Paths.preferences, p1Routes.preferences),
    async (_request, reply, send) => {
      const response = await send();
      return response.ok
        ? reply.send(appearancePreferences.parse(await response.json()))
        : reply;
    },
    true,
  );
  expose(
    upstreamRoute(p1Paths.preferences, p1Routes.updatePreferences),
    async (request, reply, send) => {
      const input = appearancePreferences.safeParse(request.body);
      if (!input.success) return invalid(reply);
      const response = await send({ body: input.data });
      return response.ok
        ? reply.send(appearancePreferences.parse(await response.json()))
        : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.feed, p1Routes.feed),
    async (request, reply, send) => {
      const query = feedQuery.safeParse(request.query);
      if (!query.success) return invalid(reply);
      const { cursor, limit, scope } = query.data;
      const response = await send({
        query: {
          ...(scope && { scope }),
          ...(cursor !== undefined && { cursor }),
          ...(limit !== undefined && { limit: String(limit) }),
        },
      });
      return response.ok
        ? reply.send(feedPage.parse(await response.json()))
        : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.readPost, p1Routes.readPost),
    async (request, reply, send) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return invalid(reply);
      const response = await send(params.data);
      return response.ok
        ? reply.send(postItem.parse(await response.json()))
        : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.createPost, p1Routes.createPost),
    async (request, reply, send) => {
      const parsed = newPost.safeParse(request.body);
      if (!parsed.success) return invalid(reply);
      let body: typeof parsed.data & { displayName?: string } = parsed.data;
      if (!body.anonymous && request.headers[actAsHeader] === undefined) {
        const me = await send({}, p1Routes.me);
        if (!me.ok) return reply;
        body = {
          ...body,
          displayName: identityMe.parse(await me.json()).displayName,
        };
      }
      const response = await send({ body });
      if (!response.ok) return reply;
      if (response.status !== 201) {
        await response.body?.cancel();
        throw new Error('Status tạo bài không hợp lệ.');
      }
      return reply.code(201).send(postItem.parse(await response.json()));
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.editPost, p1Routes.editPost),
    async (request, reply, send) => {
      const params = postParams.safeParse(request.params);
      const body = editPost.safeParse(request.body);
      if (
        !params.success ||
        !body.success ||
        (request.headers[actAsHeader] !== undefined &&
          (!postId.safeParse(params.data.id).success ||
            !actingAccountId.safeParse(request.headers[actAsHeader]).success))
      )
        return invalid(reply);
      const response = await send({ ...params.data, body: body.data });
      return response.ok ? reply.code(204).send() : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.editComment, p1Routes.editComment),
    async (request, reply, send) => {
      const params = commentParams.safeParse(request.params);
      const body = editPost.safeParse(request.body);
      if (!params.success || !body.success) return invalid(reply);
      const response = await send({ ...params.data, body: body.data });
      return response.ok ? reply.code(204).send() : reply;
    },
  );

  expose(
    upstreamRoute(p1Paths.me, p1Routes.me),
    async (request, reply, send) => {
      const response = await send();
      if (!response.ok) return reply;
      const profile = identityMe.parse(await response.json());
      const academic = await call('community', academicRoutes.me, {
        authorization: request.headers.authorization ?? '',
        requestId: request.id,
      })
        .then(async (result) => {
          if (result.ok)
            return academicRoutes.me.result.parse(await result.json());
          await result.body?.cancel();
          return undefined;
        })
        .catch(() => undefined);
      return reply.send(identityMe.parse({ ...profile, ...academic }));
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.posts, p1Routes.posts),
    async (request, reply, send) => {
      const input = adminPostQuery.safeParse(request.query);
      if (!input.success) return invalid(reply);
      const { cursor, status } = input.data;
      const response = await send({
        query: {
          ...(cursor !== undefined && { cursor }),
          ...(status !== undefined && { status }),
        },
      });
      return response.ok
        ? reply.send(adminPostPage.parse(await response.json()))
        : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.users, p1Routes.users),
    async (request, reply, send) => {
      const input = adminUserQuery.safeParse(request.query);
      if (!input.success) return invalid(reply);
      const { cursor, q } = input.data;
      const response = await send({
        query: {
          ...(cursor !== undefined && { cursor }),
          ...(q !== undefined && { q }),
        },
      });
      return response.ok
        ? reply.send(adminUserPage.parse(await response.json()))
        : reply;
    },
    true,
  );

  expose(
    upstreamRoute(p1Paths.stats, p1Routes.postCounts),
    async (_request, reply, send) => {
      const posts = await send();
      if (!posts.ok) return reply;
      const counts = adminPostCounts.parse(await posts.json());
      const users = await send({}, p1Routes.userCount);
      if (!users.ok) return reply;
      return reply.send(
        adminStats.parse({
          ...counts,
          ...adminUserCount.parse(await users.json()),
        }),
      );
    },
    true,
  );

  for (const [path, route, params] of [
    [p1Paths.deletePost, p1Routes.deletePagePost, postParams],
    [p1Paths.hide, p1Routes.hide, postParams],
    [p1Paths.restore, p1Routes.restore, postParams],
    [p1Paths.deleteComment, p1Routes.deleteComment, commentParams],
    [p1Paths.hideComment, p1Routes.hideComment, commentParams],
    [p1Paths.restoreComment, p1Routes.restoreComment, commentParams],
    [p1Paths.revokeSessions, p1Routes.revokeSessions, adminUserParams],
  ] as const) {
    expose(
      upstreamRoute(path, route),
      async (request, reply, send) => {
        const input = params.safeParse(request.params);
        if (!input.success) return invalid(reply);
        const pageDelete = route === p1Routes.deletePagePost;
        const actAs = request.headers[actAsHeader] !== undefined;
        if (pageDelete && actAs && !postId.safeParse(input.data.id).success)
          return invalid(reply);
        const response = await send(
          input.data,
          pageDelete && !actAs ? p1Routes.deletePost : undefined,
        );
        if (!response.ok) return reply;
        if (response.status !== 204) {
          await response.body?.cancel();
          throw new Error('Status cập nhật không hợp lệ.');
        }
        return reply.code(204).send();
      },
      true,
    );
  }
}
