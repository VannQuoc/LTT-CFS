import {
  p1Problem,
  storyDirectMessageRoute,
  storyRoutes,
  storyProfilesRoute,
  storyProfilesResult,
  storyMediaTypesRoute,
  storyMediaTypesResult,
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
  details: ReturnType<typeof createStoryDetailsClient>,
) {
  async function enrich<T extends { id: string; authorId: string }>(
    actor: string,
    rows: T[],
  ) {
    const [profiles, types] = await Promise.all([
      details
        .profiles(actor, {
          accountIds: [...new Set(rows.map(({ authorId }) => authorId))],
        })
        .catch(() => []),
      details.types(rows.map(({ id }) => id)).catch(() => []),
    ]);
    const authors = new Map(
      profiles.map(({ profile }) => [profile.accountId, profile]),
    );
    const kinds = new Map(types.map(({ id, mediaType }) => [id, mediaType]));
    return rows.map((row) => ({
      ...row,
      author: authors.get(row.authorId),
      mediaType: kinds.get(row.id),
    }));
  }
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
            return (
              await enrich(actor, [
                await stories.create(
                  actor,
                  storyRoutes.create.body.parse(body.data),
                ),
              ])
            )[0];
          case storyRoutes.rings: {
            const page = await stories.rings(actor, cursor);
            const profiles = await details
              .profiles(actor, {
                accountIds: page.items.map(({ authorId }) => authorId),
              })
              .catch(() => []);
            const authors = new Map(
              profiles.map(({ profile }) => [profile.accountId, profile]),
            );
            return {
              ...page,
              items: page.items.map((item) => ({
                ...item,
                author: authors.get(item.authorId),
              })),
            };
          }
          case storyRoutes.byAuthor: {
            const page = await stories.byAuthor(actor, id);
            return { items: await enrich(actor, page.items) };
          }
          case storyRoutes.detail:
            return (
              await enrich(actor, [(await stories.read(actor, id)).story])
            )[0];
          case storyRoutes.viewed:
            return await stories.markViewed(actor, id);
          case storyRoutes.viewers: {
            const page = await stories.viewers(actor, id, cursor);
            const profiles = await details
              .profiles(actor, {
                userIds: page.items.map(({ userId }) => userId),
              })
              .catch(() => []);
            const byUser = new Map(
              profiles.map(({ userId, profile }) => [userId, profile]),
            );
            return {
              ...page,
              items: page.items.map((item) => ({
                ...item,
                profile: byUser.get(item.userId),
              })),
            };
          }
          case storyRoutes.closeFriends: {
            const selection = storyRoutes.closeFriends.body.parse(body.data);
            if ('userIds' in selection)
              return await stories.setFriends(actor, selection.userIds);
            stories.checkFriendsLimit(selection.accountIds);
            const users = await details.profiles(actor, selection);
            if (users.length !== new Set(selection.accountIds).size)
              return failure(reply, 'p1.forbidden');
            return await stories.setFriends(
              actor,
              users.map(({ userId }) => userId),
            );
          }
          case storyRoutes.listCloseFriends: {
            const page = await stories.friends(actor);
            const accounts = await details
              .profiles(actor, page)
              .then((items) => items.map(({ profile }) => profile))
              .catch(() => undefined);
            return { ...page, accounts };
          }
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

export function createStoryDetailsClient(
  community: string,
  media: string,
  key: string,
  timeout: () => number,
) {
  const sign = createServiceTokenSigner('content', key);
  async function call<R>(
    origin: string,
    route: typeof storyProfilesRoute | typeof storyMediaTypesRoute,
    body: object,
    schema: z.ZodType<R>,
  ) {
    const response = await fetch(new URL(route.path, origin), {
      method: route.method,
      headers: {
        'x-service-token': sign(route.target),
        'content-type': 'application/json',
      },
      signal: AbortSignal.timeout(timeout()),
      redirect: 'error',
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new StoryFailure('p1.unavailable');
    }
    return schema.parse(await response.json());
  }
  return {
    profiles: async (
      actorId: string,
      ids: { accountIds: string[] } | { userIds: string[] },
    ) =>
      ('accountIds' in ids ? ids.accountIds : ids.userIds).length
        ? (
            await call(
              community,
              storyProfilesRoute,
              { actorId, ...ids },
              storyProfilesResult,
            )
          ).items
        : [],
    types: async (targets: string[]) =>
      targets.length
        ? (
            await call(
              media,
              storyMediaTypesRoute,
              { targets },
              storyMediaTypesResult,
            )
          ).items
        : [],
  };
}
