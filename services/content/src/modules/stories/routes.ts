import {
  p1Problem,
  storyDirectMessageRoute,
  storyRoutes,
} from '@ltt/contracts';
import type { storyInteraction } from '@ltt/contracts';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type { z } from 'zod';
import { failure } from '../../internal-route.js';
import type { contentRoute } from '../../internal-route.js';
import { Stories, StoryFailure } from './store.js';

export function createStoryMessagingClient(
  origin: string,
  signingKey: string,
  timeout: () => number,
) {
  const sign = createServiceTokenSigner('content', signingKey);
  const route = storyDirectMessageRoute;
  return async (
    actorId: string,
    recipientId: string,
    storyId: string,
    interaction: z.infer<typeof storyInteraction>,
  ) => {
    const response = await fetch(new URL(route.path, origin), {
      method: route.method,
      signal: AbortSignal.timeout(timeout()),
      headers: {
        'x-service-token': sign(route.target),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ actorId, recipientId, storyId, interaction }),
    });
    if (!response.ok)
      throw new StoryFailure(p1Problem.parse(await response.json()).code);
    return storyRoutes.interact.result.parse(await response.json());
  };
}

export function registerStoryRoutes(
  route: ReturnType<typeof contentRoute>,
  stories: Stories,
  enabled: () => boolean,
  interact: ReturnType<typeof createStoryMessagingClient>,
) {
  for (const definition of Object.values(storyRoutes)) {
    route(definition, async (actor, request, reply) => {
      if (!enabled()) return failure(reply, 'p1.not_found');
      const params = definition.params.safeParse(request.params ?? {});
      const body = definition.body.safeParse(request.body ?? {});
      const query = definition.query.safeParse(request.query ?? {});
      if (!params.success || !body.success || !query.success)
        return failure(reply, 'p1.invalid_request');
      const id = 'id' in params.data ? String(params.data.id) : '';
      const cursor =
        'cursor' in query.data && typeof query.data.cursor === 'string'
          ? query.data.cursor
          : undefined;
      try {
        switch (definition) {
          case storyRoutes.create:
            return await stories.create(
              actor,
              storyRoutes.create.body.parse(body.data),
            );
          case storyRoutes.rings:
            return await stories.rings(actor, cursor);
          case storyRoutes.byAuthor:
            return await stories.byAuthor(actor, id);
          case storyRoutes.detail:
            return (await stories.read(actor, id)).story;
          case storyRoutes.viewed:
            return await stories.markViewed(actor, id);
          case storyRoutes.viewers:
            return await stories.viewers(actor, id, cursor);
          case storyRoutes.closeFriends:
            return await stories.setFriends(
              actor,
              storyRoutes.closeFriends.body.parse(body.data).userIds,
            );
          case storyRoutes.listCloseFriends:
            return await stories.friends(actor);
          case storyRoutes.asset:
            return await stories.asset(actor, id);
          case storyRoutes.interact: {
            const { userId } = await stories.read(actor, id);
            return await interact(
              actor,
              userId,
              id,
              storyRoutes.interact.body.parse(body.data),
            );
          }
        }
      } catch (error) {
        if (error instanceof StoryFailure) return failure(reply, error.code);
        throw error;
      }
    });
  }
}
