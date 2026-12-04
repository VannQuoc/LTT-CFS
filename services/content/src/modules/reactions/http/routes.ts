import {
  p1Routes,
  postParams,
  reactionQuery,
  reactionSummaries,
  reactionSummary,
  setReaction,
} from '@ltt/contracts';
import type { ServiceDefinition } from '@ltt/service-kit';
import { contentRoute, failure } from '../../../internal-route.js';
import type { ContentRouteAuth } from '../../../internal-route.js';
import type { ReactionStore } from '../application/reactions.js';

export function registerReactionRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  options: ContentRouteAuth & {
    store: ReactionStore;
    limits(): { kinds: readonly string[]; maxBatch: number };
  },
) {
  const { store, limits } = options;
  const route = contentRoute(server, options);

  for (const [target, definition] of [
    ['post', p1Routes.setPostReaction],
    ['post', p1Routes.clearPostReaction],
    ['comment', p1Routes.setCommentReaction],
    ['comment', p1Routes.clearCommentReaction],
  ] as const) {
    route(definition, async (actor, request, reply) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const { kinds } = limits();
      let kind: string | null = null;
      if (definition.method === 'PUT') {
        const input = setReaction.safeParse(request.body);
        if (!input.success || !kinds.includes(input.data.kind))
          return failure(reply, 'p1.invalid_request');
        kind = input.data.kind;
      }
      const result = await store.change(
        actor,
        target,
        params.data.id,
        kind,
        kinds,
      );
      return result
        ? reactionSummary.parse(result)
        : failure(reply, 'p1.not_found');
    });
  }

  route(p1Routes.reactions, async (actor, request, reply) => {
    const query = reactionQuery.safeParse(request.query);
    if (!query.success) return failure(reply, 'p1.invalid_request');
    const { kinds, maxBatch } = limits();
    const { posts, comments } = query.data;
    if ((posts?.length ?? 0) + (comments?.length ?? 0) > maxBatch)
      return failure(reply, 'p1.invalid_request');
    return reactionSummaries.parse({
      items: await store.list(actor, query.data, kinds),
    });
  });
}
