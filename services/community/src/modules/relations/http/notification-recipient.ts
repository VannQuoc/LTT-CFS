import {
  communityRoutes,
  notificationRecipientQuery,
  notificationRecipientResult,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import { communityServiceRoute, routeInput } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';

export function registerNotificationRecipientRoute(
  server: Parameters<ServiceDefinition['routes']>[0],
  database: DbSession,
  verifyService: CommunityRouteAuth['verifyService'],
) {
  communityServiceRoute(
    server,
    communityRoutes.notificationRecipient,
    verifyService,
    async (request) => {
      const { recipientId, actorId = null } = routeInput(
        notificationRecipientQuery,
        request.query,
      );
      const [result] = await database.execute(sql`
      SELECT EXISTS (SELECT 1 FROM accounts WHERE user_id = ${recipientId} AND status = 'active')
        AND (${actorId}::uuid IS NULL OR (
          ${actorId}::uuid <> ${recipientId}
          AND EXISTS (SELECT 1 FROM accounts WHERE user_id = ${actorId} AND status = 'active')
          AND NOT EXISTS (
            SELECT 1 FROM blocks WHERE (blocker_user_id, blocked_user_id) IN
              ((${recipientId}, ${actorId}), (${actorId}, ${recipientId}))
          )
          AND NOT EXISTS (
            SELECT 1 FROM mutes m JOIN accounts a ON a.id = m.account_id
            WHERE m.muter_user_id = ${recipientId} AND a.user_id = ${actorId}
          )
        )) AS allowed
    `);
      return notificationRecipientResult.parse(result);
    },
  );
}
