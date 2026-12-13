import { createHash, randomBytes } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';

type Limits = { userQuota: number; schoolQuota: number; ttlHours: number };

function digest(code: string) {
  return createHash('sha256').update(code).digest();
}

export class PgSignupInvites {
  private readonly db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.db = db;
  }

  async issue(issuer: string, school: string, limits: Limits) {
    const code = randomBytes(32).toString('base64url');
    return this.db.transaction(async (tx) => {
      const [user] = await tx.execute(sql`
        SELECT 1 FROM users WHERE id = ${issuer} AND status = 'active'
          AND email_verified_at IS NOT NULL FOR UPDATE
      `);
      if (!user) return { status: 'forbidden' } as const;
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtextextended('identity.signupInvites:' || ${school}::text, 0))
      `);
      const [created] = await tx.execute<{ expiresAt: string }>(sql`
        INSERT INTO signup_invites (code_hash, issuer_id, school_id, expires_at)
        SELECT ${digest(code)}, ${issuer}, ${school},
          statement_timestamp() + make_interval(hours => ${limits.ttlHours})
        WHERE (SELECT count(*) FROM signup_invites
          WHERE issuer_id = ${issuer} AND expires_at > statement_timestamp()) < ${limits.userQuota}
          AND (SELECT count(*) FROM signup_invites
          WHERE school_id = ${school} AND expires_at > statement_timestamp()) < ${limits.schoolQuota}
        RETURNING to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"
      `);
      if (!created) return { status: 'quota' } as const;
      return {
        status: 'issued',
        code,
        expiresAt: created.expiresAt,
      } as const;
    });
  }
}

export async function redeemSignupInvite(tx: DbSession, code: string) {
  const [row] = await tx.execute<{ schoolId: string; issuerId: string }>(sql`
    UPDATE signup_invites AS i SET redeemed_at = statement_timestamp()
    WHERE i.code_hash = ${digest(code)} AND i.redeemed_at IS NULL
      AND i.expires_at > statement_timestamp()
      AND EXISTS (SELECT 1 FROM users WHERE id = i.issuer_id AND status = 'active')
    RETURNING i.school_id AS "schoolId", i.issuer_id AS "issuerId"
  `);
  return row;
}
