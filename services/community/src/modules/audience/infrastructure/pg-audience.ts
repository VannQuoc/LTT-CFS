import { hasPermission, maxAudienceKeys } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { effectivePermissions } from '../../permissions/application/permissions.js';
import { PgPermissionSnapshots } from '../../permissions/infrastructure/pg-permissions.js';
import type { AudienceDetailsStore } from '../application/audience.js';

export class PgAudience implements AudienceDetailsStore {
  private readonly database: ServiceDatabase;

  constructor(database: ServiceDatabase) {
    this.database = database;
  }

  async loadKeys(userId: string): Promise<string[]> {
    // Tính giới hạn trên các khoá còn lại. Hàm dựng kết quả luôn thêm public.
    const rows = await this.database.execute<{ key: string }>(sql`
      SELECT audience.key
      FROM (
        SELECT CASE WHEN g.type = 'school' THEN 'school:' || g.school_id
                    ELSE 'group:' || g.id || ':' || scope.kind END AS key
        FROM memberships m JOIN groups g ON g.id = m.group_id
        CROSS JOIN (VALUES ('public'), ('members')) AS scope(kind)
        WHERE m.user_id = ${userId} AND m.status = 'active'
          AND (g.type <> 'school' OR scope.kind = 'public')
        UNION
        SELECT 'followers:' || account_id
        FROM follows WHERE follower_user_id = ${userId} AND status = 'active'
      ) AS audience
      LIMIT ${maxAudienceKeys}
    `);
    return rows.map(({ key }) => key);
  }

  async loadDetails(userId: string) {
    return this.database.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
      );
      const [state] = await tx.execute<{
        revision: number;
        accountId: string | null;
        blockedUserIds: string[];
        follows: string[];
      }>(sql`
        SELECT coalesce((SELECT version FROM user_audience_versions WHERE user_id = ${userId}), 0)::float8 AS revision,
          (SELECT id FROM accounts WHERE user_id = ${userId} AND type = 'personal'
            AND status = 'active') AS "accountId",
          ARRAY(SELECT blocked_user_id FROM blocks WHERE blocker_user_id = ${userId}
            UNION SELECT blocker_user_id FROM blocks WHERE blocked_user_id = ${userId}) AS "blockedUserIds",
          ARRAY(SELECT account_id FROM follows WHERE follower_user_id = ${userId}
            AND status = 'active' ORDER BY account_id LIMIT ${maxAudienceKeys}) AS follows
      `);
      if (!state) throw new Error('Không đọc được trạng thái người xem.');
      const groups = await tx.execute<{
        id: string;
        type: string;
        school_id: string;
      }>(sql`
        SELECT g.id, g.type, g.school_id FROM memberships m JOIN groups g ON g.id = m.group_id
        WHERE m.user_id = ${userId} AND m.status = 'active' AND g.status = 'active'
        ORDER BY g.id LIMIT ${maxAudienceKeys}
      `);
      const keys = new Set(['public']);
      const spaces: string[] = [];
      const snapshots = new PgPermissionSnapshots(this.database, tx);
      const view = async (group: string, space?: string) =>
        hasPermission(
          (await effectivePermissions(snapshots, userId, group, space)) ?? 0n,
          'VIEW_SPACE',
        );
      for (const group of groups) {
        if (!(await view(group.id))) continue;
        if (group.type === 'school') keys.add('school:' + group.id);
        else {
          keys.add('group:' + group.id + ':members');
          keys.add('group:' + group.id + ':public');
        }
      }
      const schools = groups
        .filter(({ id }) => keys.has('school:' + id))
        .map(({ id }) => id);
      const publicGroups = await tx.execute<{ id: string }>(sql`
        SELECT g.id FROM groups g WHERE g.type <> 'school' AND g.status = 'active'
          AND g.school_id = ANY(${sql.param(schools)}::uuid[])
          AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.group_id = g.id AND m.user_id = ${userId})
        ORDER BY g.id LIMIT ${maxAudienceKeys}
      `);
      for (const { id } of publicGroups) keys.add('group:' + id + ':public');
      const groupIds = groups
        .filter(
          ({ id }) =>
            keys.has('school:' + id) || keys.has('group:' + id + ':members'),
        )
        .map(({ id }) => id);
      const candidates = await tx.execute<{ id: string; group_id: string }>(sql`
        SELECT id, group_id FROM spaces WHERE group_id = ANY(${sql.param(groupIds)}::uuid[])
        ORDER BY id LIMIT ${maxAudienceKeys}
      `);
      for (const space of candidates) {
        if (await view(space.group_id, space.id)) spaces.push(space.id);
      }
      for (const id of state.follows) keys.add('followers:' + id);
      if (state.accountId) keys.add('followers:' + state.accountId);
      return {
        keys: [...keys],
        revision: state.revision,
        blockedUserIds: state.blockedUserIds,
        spaces,
        accountId: state.accountId,
      };
    });
  }
}
