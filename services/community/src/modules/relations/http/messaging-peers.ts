import {
  messagingPeersInput,
  messagingPeersResult,
  messagingPeersRoute,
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
  limit: () => number,
) {
  communityServiceRoute(
    server,
    messagingPeersRoute,
    verify,
    async (request, reply) => {
      const { actorId, userIds } = routeInput(
        messagingPeersInput,
        request.body,
      );
      if (userIds.length > limit()) return failure(reply, 'p1.invalid_request');
      const peers = await db.execute(sql`
      SELECT peer.id AS "userId",
        EXISTS (SELECT 1 FROM accounts a WHERE a.user_id = peer.id AND a.type = 'personal' AND a.status = 'active') AS eligible,
        EXISTS (SELECT 1 FROM blocks WHERE (blocker_user_id, blocked_user_id) IN
          ((${actorId}::uuid, peer.id), (peer.id, ${actorId}::uuid))) AS blocked,
        EXISTS (SELECT 1 FROM friendships WHERE user_low = least(${actorId}::uuid, peer.id)
          AND user_high = greatest(${actorId}::uuid, peer.id)) AS friends
      FROM unnest(${sql.param(userIds)}::uuid[]) AS peer(id)
    `);
      return messagingPeersResult.parse({ peers });
    },
  );
}
