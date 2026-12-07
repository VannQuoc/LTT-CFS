import {
  communityRoutes,
  mentionLookupQuery,
  mentionLookupResult,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import { communityServiceRoute, routeInput } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';

export function registerMentionLookup(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: DbSession,
  verify: CommunityRouteAuth['verifyService'],
) {
  communityServiceRoute(
    server,
    communityRoutes.mentionLookup,
    verify,
    async (request) => {
      const { entries, viewerId = null } = routeInput(
        mentionLookupQuery,
        request.body,
      );
      const batch = entries.map(({ key, actorId, target }) => ({
        key,
        actorId,
        ...target,
      }));
      return mentionLookupResult.parse(
        await db.execute(sql`
      SELECT e.key, a.id, a.user_id AS "userId", a.handle, a.display_name AS "displayName"
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
        AS e(key integer, "actorId" uuid, "accountId" uuid, handle text)
      JOIN accounts a ON (a.id = e."accountId" OR a.handle = e.handle)
      WHERE a.type = 'personal' AND a.status = 'active' AND a.user_id <> e."actorId"
        AND EXISTS (SELECT 1 FROM accounts sender WHERE sender.user_id = e."actorId"
          AND sender.type = 'personal' AND sender.status = 'active')
        AND NOT EXISTS (
          SELECT 1 FROM blocks b WHERE (b.blocker_user_id, b.blocked_user_id) IN (
            (e."actorId", a.user_id), (a.user_id, e."actorId"),
            (${viewerId}::uuid, a.user_id), (a.user_id, ${viewerId}::uuid)
          )
        )
    `),
      );
    },
  );
}
