import {
  campusClassesInput,
  campusClassesResult,
  campusClassesRoute,
  schoolNewsAccountRoute,
  schoolNewsAccountInput,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import {
  communityServiceRoute,
  routeInput,
  failure,
} from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';

export function registerCampusClasses(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: DbSession,
  verify: CommunityRouteAuth['verifyService'],
  limit: (school: string) => number,
) {
  communityServiceRoute(
    server,
    schoolNewsAccountRoute,
    verify,
    async (request) => {
      const { actorId, accountId, schoolId } = routeInput(
        schoolNewsAccountInput,
        request.body,
      );
      const [row] =
        await db.execute(sql`SELECT 1 FROM accounts a JOIN account_managers m ON m.account_id = a.id
      WHERE a.id = ${accountId} AND a.school_id = ${schoolId} AND a.type = 'school' AND a.status = 'active'
        AND m.user_id = ${actorId}`);
      return { allowed: Boolean(row) };
    },
  );
  communityServiceRoute(
    server,
    campusClassesRoute,
    verify,
    async (request, reply) => {
      const input = routeInput(campusClassesInput, request.body);
      const { schoolId, actorId, classId } = input;
      const classes = await db.execute(sql`
      SELECT g.id, g.name, coalesce(m.status = 'active', false) AS member
      FROM groups g LEFT JOIN memberships m ON m.group_id = g.id AND m.user_id = ${actorId}
      WHERE g.school_id = ${schoolId} AND g.type = 'class' AND g.status = 'active'
        AND (${classId ?? null}::uuid IS NOT NULL AND g.id = ${classId ?? null}
          OR ${classId ?? null}::uuid IS NULL AND m.status = 'active')
      ORDER BY g.id
    `);
      if (!input.roster || !classId || classes.length === 0)
        return campusClassesResult.parse({ classes });
      const cap = limit(schoolId);
      const members = await db.execute<{ id: string }>(sql`
      SELECT m.user_id AS id FROM memberships m JOIN memberships s ON s.group_id = ${schoolId}
        AND s.user_id = m.user_id AND s.status = 'active'
      JOIN accounts a ON a.user_id = m.user_id AND a.type = 'personal' AND a.status = 'active'
      WHERE m.group_id = ${classId} AND m.status = 'active' ORDER BY m.user_id LIMIT ${cap + 1}
    `);
      if (members.length > cap) return failure(reply, 'p1.conflict');
      return campusClassesResult.parse({
        classes,
        recipients: members.map(({ id }) => id),
      });
    },
  );
}
