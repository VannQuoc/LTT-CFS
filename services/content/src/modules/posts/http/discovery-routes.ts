import {
  currentPostItem,
  feedPage,
  feedQuery,
  hashtagParams,
  handle,
  handleParams,
  p1Routes,
  postParams,
  postSearchResults,
  searchQuery,
  searchSchoolParams,
  trendingHashtags,
} from '@ltt/contracts';
import { contentRoute, failure } from '../../../internal-route.js';
import { publicPost } from '../application/posts.js';
import { hashtagKey } from '../domain/hashtags.js';
import type { PgPosts } from '../infrastructure/pg-posts.js';
import type { createCursorCodec } from './cursor.js';
import type { createPostAudienceClient } from '../infrastructure/audience.js';

export function registerPostDiscovery(
  route: ReturnType<typeof contentRoute>,
  store: Pick<PgPosts, 'listCollection' | 'trending' | 'setSaved' | 'search'>,
  cursors: ReturnType<typeof createCursorCodec>,
  limits: () => {
    pageSize: number;
    maxPageSize: number;
    trendingHours: number;
    trendingLimit: number;
    searchLimit: number;
  },
  profileTarget?: ReturnType<typeof createPostAudienceClient>['profileTarget'],
) {
  if (profileTarget)
    route(p1Routes.profilePosts, async (actor, request, reply) => {
      const params = handleParams.safeParse(request.params);
      const query = feedQuery.safeParse(request.query);
      const name = handle.safeParse(
        params.success ? params.data.handle.toLowerCase() : null,
      );
      if (!name.success || !query.success)
        return failure(reply, 'p1.invalid_request');
      const target = await profileTarget(name.data, actor);
      if (!target) return failure(reply, 'p1.not_found');
      const purpose = 'profile-posts.v1:' + target.accountId + ':' + actor;
      const cursor = cursors.decode(query.data.cursor, purpose);
      const { pageSize, maxPageSize } = limits();
      const limit = query.data.limit ?? Math.min(pageSize, maxPageSize);
      if (cursor === null || limit > maxPageSize)
        return failure(reply, 'p1.invalid_request');
      const rows = await store.listCollection(actor, cursor, limit + 1, {
        kind: 'profile',
        ...target,
      });
      const page = rows.slice(0, limit);
      return feedPage.parse({
        items: page.map(({ post }) => currentPostItem.parse(publicPost(post))),
        nextCursor: cursors.encode(
          rows.length > limit ? page.at(-1)?.position : undefined,
          purpose,
        ),
      });
    });

  for (const definition of [p1Routes.savedPosts, p1Routes.hashtagFeed]) {
    route(definition, async (actor, request, reply) => {
      const query = feedQuery.safeParse(request.query);
      const params = hashtagParams.safeParse(request.params);
      const saved = definition === p1Routes.savedPosts;
      if (!query.success || (!saved && !params.success))
        return failure(reply, 'p1.invalid_request');
      const key = params.success ? hashtagKey(params.data.tag) : '';
      const purpose = saved
        ? 'saved-posts.v1:' + actor
        : 'hashtag-feed.v1:' + key;
      const cursor = cursors.decode(query.data.cursor, purpose);
      const { pageSize, maxPageSize } = limits();
      const limit = query.data.limit ?? Math.min(pageSize, maxPageSize);
      if (cursor === null || limit > maxPageSize)
        return failure(reply, 'p1.invalid_request');
      const rows = await store.listCollection(
        actor,
        cursor,
        limit + 1,
        saved ? { kind: 'saved' } : { kind: 'tag', key },
      );
      const page = rows.slice(0, limit);
      return feedPage.parse({
        items: page.map(({ post }) => currentPostItem.parse(publicPost(post))),
        nextCursor: cursors.encode(
          rows.length > limit ? page.at(-1)?.position : undefined,
          purpose,
        ),
      });
    });
  }

  for (const definition of [p1Routes.savePost, p1Routes.unsavePost]) {
    route(definition, async (actor, request, reply) => {
      const params = postParams.safeParse(request.params);
      if (!params.success) return failure(reply, 'p1.invalid_request');
      const saved = await store.setSaved(
        actor,
        params.data.id,
        definition === p1Routes.savePost,
      );
      return saved ? reply.code(204).send() : failure(reply, 'p1.not_found');
    });
  }

  route(p1Routes.trendingHashtags, async (actor, request, reply) => {
    const params = searchSchoolParams.safeParse(request.params);
    if (!params.success) return failure(reply, 'p1.invalid_request');
    const { trendingHours, trendingLimit } = limits();
    const rows = await store.trending(
      actor,
      params.data.schoolId.toLowerCase(),
      trendingHours,
      trendingLimit,
    );
    return rows ? trendingHashtags.parse(rows) : failure(reply, 'p1.not_found');
  });

  route(p1Routes.searchPosts, async (actor, request, reply) => {
    const query = searchQuery.safeParse(request.query);
    const { searchLimit } = limits();
    if (
      !query.success ||
      (query.data.limit && Number(query.data.limit) > searchLimit)
    )
      return failure(reply, 'p1.invalid_request');
    const rows = await store.search(
      actor,
      query.data.q,
      Number(query.data.limit ?? searchLimit),
    );
    return postSearchResults.parse(
      rows.map((post) => {
        const {
          mine: _mine,
          mentions: _mentions,
          ...result
        } = publicPost(post);
        return result;
      }),
    );
  });
}
