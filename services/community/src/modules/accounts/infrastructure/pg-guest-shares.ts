import { createHash, randomBytes } from 'node:crypto';
import type { guestShareTarget } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';

function digest(token: string) {
  return createHash('sha256').update(token).digest();
}

export function guestShares(db: ServiceDatabase) {
  return {
    async issue(
      actor: string,
      target: z.output<typeof guestShareTarget>,
      ttlHours: number,
    ) {
      const token = randomBytes(32).toString('base64url');
      const [row] = await db.execute<{ expiresAt: string }>(sql`
        INSERT INTO guest_shares (token_hash, owner_id, target, expires_at)
        SELECT ${digest(token)}, id, ${JSON.stringify(target)}::jsonb,
          statement_timestamp() + make_interval(hours => ${ttlHours})
        FROM accounts WHERE user_id = ${actor} AND status = 'active'
        RETURNING to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"
      `);
      return row && { token, expiresAt: row.expiresAt };
    },
    async revoke(actor: string, token: string) {
      const [row] = await db.execute(sql`
        DELETE FROM guest_shares s USING accounts a
        WHERE s.owner_id = a.id AND a.user_id = ${actor} AND s.token_hash = ${digest(token)}
        RETURNING s.owner_id
      `);
      return row !== undefined;
    },
    async resolve(token: string) {
      const [row] = await db.execute<{ target: unknown }>(sql`
        SELECT s.target FROM guest_shares s JOIN accounts a ON a.id = s.owner_id
        WHERE s.token_hash = ${digest(token)} AND s.expires_at > statement_timestamp()
          AND a.status = 'active'
      `);
      return row?.target;
    },
  };
}
