import { maxAudienceKeys } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type { AudienceStore } from '../application/audience.js';

export class PgAudience implements AudienceStore {
  private readonly database: DbSession;

  constructor(database: DbSession) {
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
}
