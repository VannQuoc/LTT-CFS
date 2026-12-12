import {
  campusReviewerNamesInput,
  campusReviewerNamesResult,
  communityRoutes,
  myMembershipsQuery,
  myMembershipsResult,
  myManagementScopesQuery,
  myManagementScopesResult,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityRoute,
  communityServiceRoute,
  routeInput,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import {
  myManagementScopes,
  myMemberships,
} from '../../permissions/infrastructure/pg-permissions.js';

export function registerMembershipRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: ServiceDatabase,
  auth: CommunityRouteAuth,
  pageSize: () => number,
) {
  communityRoute(server, auth)(
    communityRoutes.myMemberships,
    async (actor, request) => {
      const { after } = routeInput(myMembershipsQuery, request.query);
      return myMembershipsResult.parse(
        await myMemberships(db, actor, after, pageSize()),
      );
    },
  );
  communityRoute(server, auth)(
    communityRoutes.myManagementScopes,
    async (actor, request) => {
      const { after } = routeInput(myManagementScopesQuery, request.query);
      return myManagementScopesResult.parse(
        await myManagementScopes(db, actor, after, pageSize()),
      );
    },
  );
  communityServiceRoute(
    server,
    communityRoutes.campusReviewerNames,
    auth.verifyService,
    async (request) => {
      const { schoolId, userIds } = routeInput(
        campusReviewerNamesInput,
        request.body,
      );
      const rows = await db.execute(sql`
      SELECT a.user_id AS "userId", a.display_name AS "displayName"
      FROM accounts a JOIN memberships m ON m.user_id = a.user_id
      JOIN groups g ON g.id = m.group_id
      WHERE a.type = 'personal' AND a.status = 'active' AND m.status = 'active'
        AND g.id = ${schoolId} AND g.type = 'school' AND g.status = 'active'
        AND a.user_id IN (${sql.join(
          userIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})
    `);
      return campusReviewerNamesResult.parse({ names: rows });
    },
  );
}
