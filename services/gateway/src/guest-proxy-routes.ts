import {
  communityRoutes,
  communityPaths,
  guestPlacePreview,
  guestPlaceRoute,
  guestPostPreview,
  guestShareItem,
  guestShareTarget,
  guestTokenParams,
  p1Failure,
  p1Routes,
  profileItem,
} from '@ltt/contracts';
import type { FastifyReply } from '@ltt/service-kit';
import type { z } from 'zod';
import type { createInternalHttp } from './internal-http.js';
import type { ExposeRoute } from './p1-proxy-routes.js';

function notFound(reply: FastifyReply) {
  return reply
    .code(404)
    .type('application/problem+json')
    .send(p1Failure('p1.not_found'));
}

export function registerGuestProxies(
  expose: ExposeRoute,
  call: ReturnType<typeof createInternalHttp>,
) {
  async function preview(
    target: z.output<typeof guestShareTarget>,
    requestId: string,
  ) {
    const route = {
      profile: communityRoutes.guestProfilePreview,
      post: p1Routes.guestPostPreview,
      place: guestPlaceRoute,
    }[target.kind];
    const params = {
      id: target.id,
      ...(target.kind === 'place' && { schoolId: target.schoolId }),
    };
    const response = await call(route.target, route, { params, requestId });
    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 404) return;
      throw new Error('Không đọc được bản xem trước.');
    }
    const schema = {
      profile: profileItem,
      post: guestPostPreview,
      place: guestPlacePreview,
    }[target.kind];
    return { kind: target.kind, item: schema.parse(await response.json()) };
  }

  const issue = communityRoutes.issueGuestShare;
  expose(
    {
      path: communityPaths.issueGuestShare,
      route: issue,
      target: issue.target,
      method: issue.method,
    },
    async (request, reply, send) => {
      const input = guestShareTarget.parse(request.body);
      if (!(await preview(input, request.id))) return notFound(reply);
      const response = await send();
      return response.ok
        ? reply.code(201).send(guestShareItem.parse(await response.json()))
        : reply;
    },
    true,
    (request) => {
      const parsed = guestShareTarget.safeParse(request.body);
      return parsed.success ? { body: parsed.data } : undefined;
    },
  );

  const revoke = communityRoutes.revokeGuestShare;
  expose(
    {
      path: communityPaths.revokeGuestShare,
      route: revoke,
      target: revoke.target,
      method: revoke.method,
    },
    async (_request, reply, send) =>
      (await send()).ok ? reply.code(204).send() : reply,
    true,
    (request) => {
      const parsed = guestTokenParams.safeParse(request.params);
      return parsed.success ? { params: parsed.data } : undefined;
    },
  );

  const resolve = communityRoutes.resolveGuestShare;
  expose(
    {
      path: communityPaths.resolveGuestShare,
      route: resolve,
      target: resolve.target,
      method: resolve.method,
      guest: true,
    },
    async (request, reply, send) => {
      const resolved = await send();
      if (!resolved.ok) return reply;
      const target = guestShareTarget.parse(await resolved.json());
      const result = await preview(target, request.id);
      if (!result) return notFound(reply);
      if (target.kind !== 'profile') return reply.send(result);
      const posts = await call('content', p1Routes.guestProfilePosts, {
        params: { id: target.id },
        requestId: request.id,
      });
      if (!posts.ok) {
        await posts.body?.cancel();
        if (posts.status === 404) return notFound(reply);
        throw new Error('Không đọc được bài viết công khai trên hồ sơ.');
      }
      return reply.send({
        ...result,
        posts: guestPostPreview.array().parse(await posts.json()),
      });
    },
    true,
    (request) => {
      const parsed = guestTokenParams.safeParse(request.params);
      return parsed.success && request.body === undefined
        ? { params: parsed.data }
        : undefined;
    },
  );
}
