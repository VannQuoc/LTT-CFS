import {
  accountSearchResults,
  communityRoutes,
  discoverGroupsQuery,
  groupSearchResults,
  searchQuery,
} from '@ltt/contracts';
import {
  communityRoute,
  failure,
  routeInput,
} from '../../../internal-route.js';
import type { communitySearch } from '../infrastructure/pg-search.js';

export function registerSearchRoutes(
  route: ReturnType<typeof communityRoute>,
  search: ReturnType<typeof communitySearch>,
  maxResults: () => number,
) {
  const definitions = [
    [communityRoutes.searchAccounts, search.accounts, accountSearchResults],
    [communityRoutes.searchGroups, search.groups, groupSearchResults],
  ] as const;
  for (const [definition, run, response] of definitions) {
    route(definition, async (actor, request, reply) => {
      const query = routeInput(searchQuery, request.query);
      const max = maxResults();
      const limit = Number(query.limit ?? max);
      if (limit > max) return failure(reply, 'p1.invalid_request');
      return response.parse(await run(actor, query.q, limit));
    });
  }
  route(communityRoutes.discoverGroups, async (actor, request, reply) => {
    const { limit, schoolId } = routeInput(discoverGroupsQuery, request.query);
    const max = maxResults();
    const size = Number(limit ?? max);
    if (size > max) return failure(reply, 'p1.invalid_request');
    return groupSearchResults.parse(
      await search.discover(actor, schoolId, size),
    );
  });
}
