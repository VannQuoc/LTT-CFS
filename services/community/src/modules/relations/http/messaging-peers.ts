import {
  messagingPeersInput,
  messagingPeersResult,
  messagingPeersRoute,
  realtimePresenceInput,
  realtimePresenceRoute,
  storyProfilesInput,
  storyProfilesResult,
  storyProfilesRoute,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityServiceRoute,
  failure,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';

export function registerMessagingPeers(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: DbSession,
  verify: CommunityRouteAuth['verifyService'],
  limits: () => { members: number; pageSize: number },
  presenceLimit: () => number,
  storyLimit: () => number = presenceLimit,
) {
  communityServiceRoute(
    server,
    storyProfilesRoute,
    verify,
    async (request, reply) => {
      const input = routeInput(storyProfilesInput, request.body);
      const ids = 'accountIds' in input ? input.accountIds : input.userIds;
      if (ids.length > storyLimit())
        return failure(reply, 'p1.invalid_request');
      const field = 'accountIds' in input ? sql`a.id` : sql`a.user_id`;
      const items = await db.execute(sql`
      SELECT a.user_id AS "userId", jsonb_build_object('accountId', a.id, 'handle', a.handle,
        'displayName', a.display_name, 'avatarMediaId', photo.avatar_media_id) AS profile
      FROM accounts a LEFT JOIN account_profile_media photo ON photo.account_id = a.id
      WHERE a.type = 'personal' AND a.status = 'active' AND ${field} = ANY(${sql.param(ids)}::uuid[])
        AND NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker_user_id, blocked_user_id)
          IN ((a.user_id, ${input.actorId}::uuid), (${input.actorId}::uuid, a.user_id)))
    `);
      return storyProfilesResult.parse({ items });
    },
  );
  communityServiceRoute(
    server,
    messagingPeersRoute,
    verify,
    async (request, reply) => {
      const input = routeInput(messagingPeersInput, request.body);
      const { actorId } = input;
      const { members, pageSize } = limits();
      const roster = 'userIds' in input && input.conversationRoster === true;
      const byAccount = 'accountIds' in input;
      const ids = byAccount ? input.accountIds : input.userIds;
      if (ids.length > members * (roster ? pageSize : 1))
        return failure(reply, 'p1.invalid_request');
      const user = sql`coalesce(a.user_id, peer.id)`;
      const peers = await db.execute<{
        accountId: string | null;
        profile: unknown;
        blocked: boolean;
      }>(sql`
      SELECT ${user} AS "userId", a.id IS NOT NULL AS eligible,
        EXISTS (SELECT 1 FROM blocks WHERE (blocker_user_id, blocked_user_id) IN
          ((${actorId}::uuid, ${user}), (${user}, ${actorId}::uuid))) AS blocked,
        EXISTS (SELECT 1 FROM friendships WHERE user_low = least(${actorId}::uuid, ${user})
          AND user_high = greatest(${actorId}::uuid, ${user})) AS friends,
        CASE WHEN ${byAccount} THEN a.id END AS "accountId",
        CASE WHEN ${roster} AND a.id IS NOT NULL THEN jsonb_build_object(
          'accountId', a.id, 'handle', a.handle, 'displayName', a.display_name,
          'avatarMediaId', photo.avatar_media_id) END AS profile
      FROM unnest(${sql.param(ids)}::uuid[]) AS peer(id)
      LEFT JOIN accounts a ON ${byAccount ? sql`a.id` : sql`a.user_id`} = peer.id
        AND a.type = 'personal' AND a.status = 'active'
      LEFT JOIN account_profile_media photo ON ${roster} AND photo.account_id = a.id
      WHERE NOT ${byAccount} OR a.id IS NOT NULL
    `);
      return messagingPeersResult.parse({
        peers: peers
          .filter(({ blocked }) => !byAccount || !blocked)
          .map(({ accountId, profile, ...peer }) => ({
            ...peer,
            ...(accountId && { accountId }),
            ...(profile !== null && !peer.blocked ? { profile } : {}),
          })),
      });
    },
  );
  communityServiceRoute(
    server,
    realtimePresenceRoute,
    verify,
    async (request, reply) => {
      const { actorId, userIds } = routeInput(
        realtimePresenceInput,
        request.body,
      );
      if (userIds.length > presenceLimit())
        return failure(reply, 'p1.invalid_request');
      const rows = await db.execute<{ userId: string }>(sql`
      SELECT a.user_id AS "userId" FROM accounts a
      JOIN friendships f ON f.user_low = least(a.user_id, ${actorId}::uuid)
        AND f.user_high = greatest(a.user_id, ${actorId}::uuid)
      WHERE a.type = 'personal' AND a.status = 'active'
        AND a.user_id = ANY(${sql.param(userIds)}::uuid[])
        AND EXISTS (SELECT 1 FROM accounts viewer WHERE viewer.user_id = ${actorId}
          AND viewer.type = 'personal' AND viewer.status = 'active')
        AND NOT EXISTS (SELECT 1 FROM blocks WHERE (blocker_user_id, blocked_user_id)
          IN ((a.user_id, ${actorId}::uuid), (${actorId}::uuid, a.user_id)))
    `);
      return { userIds: rows.map(({ userId }) => userId) };
    },
  );
}
