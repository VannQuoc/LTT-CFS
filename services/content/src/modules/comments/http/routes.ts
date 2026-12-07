import {
  commentItem,
  commentPage,
  commentParams,
  commentQuery,
  internalNewComment,
  editPost,
  p1Routes,
  postParams,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { contentRoute, failure } from '../../../internal-route.js';
import type { ContentRouteAuth } from '../../../internal-route.js';
import type { createCursorCodec } from '../../posts/http/cursor.js';
import { publicComment } from '../application/comments.js';
import type { CommentStore } from '../application/comments.js';

export function registerCommentRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: ContentRouteAuth & {
    store: CommentStore;
    cursors: ReturnType<typeof createCursorCodec>;
    limits(): { maxBody: number; pageSize: number; maxPageSize: number };
  },
) {
  const { store, cursors, limits } = options;
  const route = contentRoute(server, options);

  for (const [thread, definition, paramsSchema] of [
    ['comments', p1Routes.comments, postParams],
    ['replies', p1Routes.commentReplies, commentParams],
  ] as const) {
    route(definition, async (actor, request, reply) => {
      const params = paramsSchema.safeParse(request.params);
      const query = commentQuery.safeParse(request.query);
      if (!params.success || !query.success)
        return failure(reply, 'p1.invalid_request');
      const { id } = params.data;
      const { pageSize, maxPageSize } = limits();
      const limit = query.data.limit ?? Math.min(pageSize, maxPageSize);
      if (limit > maxPageSize) return failure(reply, 'p1.invalid_request');
      // Con trỏ gắn với đúng luồng theo ID trên URL, không cần tra DB trước khi giải mã.
      const purpose = thread + '.v1:' + id.toLowerCase();
      const cursor = cursors.decode(query.data.cursor, purpose);
      if (cursor === null) return failure(reply, 'p1.invalid_request');
      const result = await store.list(actor, thread, id, cursor, limit + 1);
      if (!result) return failure(reply, 'p1.not_found');
      const { rows } = result;
      const page = rows.slice(0, limit);
      const next = rows.length > limit ? page.at(-1)?.position : undefined;
      return commentPage.parse({
        items: page.map(({ comment }) => publicComment(comment)),
        nextCursor: cursors.encode(next, purpose),
      });
    });
  }

  route(p1Routes.createComment, async (actor, request, reply) => {
    const params = postParams.safeParse(request.params);
    const input = internalNewComment.safeParse(request.body);
    if (
      !params.success ||
      !input.success ||
      [...input.data.body].length > limits().maxBody
    )
      return failure(reply, 'p1.invalid_request');
    const result = await store.create(actor, params.data.id, input.data);
    if (result === 'not_found') return failure(reply, 'p1.not_found');
    if (result === 'invalid_request')
      return failure(reply, 'p1.invalid_request');
    return reply.code(201).send(commentItem.parse(publicComment(result)));
  });

  route(p1Routes.editComment, async (actor, request, reply) => {
    const params = commentParams.safeParse(request.params);
    const input = editPost.safeParse(request.body);
    if (
      !params.success ||
      !input.success ||
      [...input.data.body].length > limits().maxBody
    )
      return failure(reply, 'p1.invalid_request');
    const updated = await store.edit(actor, params.data.id, input.data.body);
    return updated ? reply.code(204).send() : failure(reply, 'p1.not_found');
  });

  for (const definition of [
    p1Routes.deleteComment,
    p1Routes.hideComment,
    p1Routes.restoreComment,
  ]) {
    route(definition, async (actor, request, reply) => {
      const params = commentParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const { id } = params.data;
      const updated =
        definition === p1Routes.deleteComment
          ? await store.remove(actor, id)
          : await store.moderate(
              actor,
              id,
              definition === p1Routes.hideComment,
            );
      return updated ? reply.code(204).send() : failure(reply, 'p1.not_found');
    });
  }
}
