import {
  communityRoutes,
  mentionLookupQuery,
  mentionLookupResult,
  settingsRegistry,
} from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { ServiceDefinition } from '@ltt/service-kit';
import { communityServiceRoute, routeInput } from '../../../internal-route.js';
import type { CommunityRouteAuth } from '../../../internal-route.js';
import { canMention } from '../domain/mention-audience.js';

export function registerMentionLookup(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: DbSession,
  verify: CommunityRouteAuth['verifyService'],
  preferences: (userId: string) => Promise<Record<string, unknown> | undefined>,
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
      type Match = (typeof mentionLookupResult)['_output'][number];
      const matches = await db.execute<
        Match & {
          sameSchool: boolean;
          mutuals: boolean;
          friends: boolean;
        }
      >(sql`
      SELECT e.key, a.id, a.user_id AS "userId", a.handle, a.display_name AS "displayName",
        EXISTS (
          SELECT 1 FROM memberships sender_membership
          JOIN memberships target_membership USING (group_id)
          JOIN groups g ON g.id = sender_membership.group_id
          WHERE g.type = 'school' AND g.status = 'active'
            AND sender_membership.user_id = e."actorId" AND sender_membership.status = 'active'
            AND target_membership.user_id = a.user_id AND target_membership.status = 'active'
        ) AS "sameSchool",
        (EXISTS (
          SELECT 1 FROM follows WHERE follower_user_id = e."actorId"
            AND account_id = a.id AND status = 'active'
        ) AND EXISTS (
          SELECT 1 FROM follows WHERE follower_user_id = a.user_id
            AND account_id = sender.id AND status = 'active'
        )) AS mutuals,
        EXISTS (
          SELECT 1 FROM friendships WHERE user_low = least(e."actorId", a.user_id)
            AND user_high = greatest(e."actorId", a.user_id)
        ) AS friends
      FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
        AS e(key integer, "actorId" uuid, "accountId" uuid, handle text)
      JOIN accounts a ON (a.id = e."accountId" OR a.handle = e.handle)
      JOIN accounts sender ON sender.user_id = e."actorId"
        AND sender.type = 'personal' AND sender.status = 'active'
      WHERE a.type = 'personal' AND a.status = 'active' AND a.user_id <> e."actorId"
        AND NOT EXISTS (
          SELECT 1 FROM blocks b WHERE (b.blocker_user_id, b.blocked_user_id) IN (
            (e."actorId", a.user_id), (a.user_id, e."actorId"),
            (${viewerId}::uuid, a.user_id), (a.user_id, ${viewerId}::uuid)
          )
        )
      `);
      const key = 'privacy.allowMentions';
      const definition = settingsRegistry[key];
      const byUser = new Map<string, ReturnType<typeof preferences>>();
      const visible = await Promise.all(
        matches.map(async ({ sameSchool, mutuals, friends, ...match }) => {
          let pending = byUser.get(match.userId);
          if (!pending) {
            pending = preferences(match.userId);
            byUser.set(match.userId, pending);
          }
          const values = await pending;
          const audience = definition.schema.safeParse(
            values?.[key] ?? definition.default,
          );
          if (
            canMention(audience.success ? audience.data : 'off', {
              sameSchool,
              mutuals,
              friends,
            })
          )
            return match;
        }),
      );
      return mentionLookupResult.parse(
        visible.filter((match) => match !== undefined),
      );
    },
  );
}
