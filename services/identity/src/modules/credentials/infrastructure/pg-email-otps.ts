import {
  createHmac,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  identitySignupSchoolGranted,
  identitySignupSchoolGrant,
  identityStudentVerified,
  studentVerifiedPayload,
} from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type {
  EmailOtpStore,
  OtpPolicy,
} from '../application/email-verification.js';

function lockUnverifiedUser(tx: DbSession, email: string) {
  return tx.execute<{ id: string }>(sql`
    SELECT id FROM users WHERE email = ${email} AND status = 'active'
      AND email_verified_at IS NULL FOR UPDATE
  `);
}

export class PgEmailOtps implements EmailOtpStore {
  private readonly db: ServiceDatabase;
  private readonly key: string;

  constructor(db: ServiceDatabase, key: string) {
    if (!key) throw new Error('Thiếu khóa băm OTP.');
    this.db = db;
    this.key = key;
  }

  private hash(email: string, code: string) {
    return createHmac('sha256', this.key)
      .update('email_otp\0')
      .update(email)
      .update('\0')
      .update(code)
      .digest();
  }

  issue(
    email: string,
    userId: string | undefined,
    { ttlMinutes, resendSeconds }: OtpPolicy,
  ) {
    return this.db.transaction(async (tx) => {
      const [user] = await lockUnverifiedUser(tx, email);
      if (!user || (userId !== undefined && userId !== user.id)) return;

      const [previous] = await tx.execute<{
        hash: Buffer;
        coolingDown: boolean;
      }>(sql`
        SELECT code_hash AS hash, resend_after > clock_timestamp() AS "coolingDown"
        FROM email_otps WHERE user_id = ${user.id}
      `);
      if (previous?.coolingDown) return;
      let code: string;
      let hash: Buffer;
      do {
        code = randomInt(1_000_000).toString().padStart(6, '0');
        hash = this.hash(email, code);
      } while (previous && timingSafeEqual(previous.hash, hash));

      const issueId = randomUUID();
      await tx.execute(sql`
        INSERT INTO email_otps (user_id, issue_id, purpose, code_hash, expires_at, resend_after)
        VALUES (${user.id}, ${issueId}, 'verify_email', ${hash},
          clock_timestamp() + ${ttlMinutes}::double precision * interval '1 minute',
          clock_timestamp() + ${resendSeconds}::double precision * interval '1 second')
        ON CONFLICT (user_id) DO UPDATE SET issue_id = excluded.issue_id,
          code_hash = excluded.code_hash, expires_at = excluded.expires_at,
          resend_after = excluded.resend_after, attempts = 0, used_at = NULL
      `);
      return { issueId, code };
    });
  }

  async pruneExpired(retentionDays: number, batchSize: number) {
    await this.db.execute(sql`
      WITH expired AS (
        SELECT user_id FROM email_otps
        WHERE resend_after <= statement_timestamp() AND least(expires_at, used_at) <=
          statement_timestamp() - ${retentionDays}::double precision * interval '24 hours'
        ORDER BY least(expires_at, used_at)
        LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM email_otps USING expired WHERE email_otps.user_id = expired.user_id
    `);
  }

  async invalidate(email: string, issueId: string) {
    await this.db.execute(sql`
      UPDATE email_otps SET used_at = clock_timestamp()
      WHERE issue_id = ${issueId} AND used_at IS NULL
        AND user_id = (SELECT id FROM users WHERE email = ${email})
    `);
  }

  confirm(email: string, code: string, maxAttempts: number) {
    return this.db.transaction(async (tx) => {
      const [user] = await lockUnverifiedUser(tx, email);
      if (!user) return false;
      const [otp] = await tx.execute<{ hash: Buffer }>(sql`
        SELECT code_hash AS hash FROM email_otps
        WHERE user_id = ${user.id} AND used_at IS NULL AND attempts < ${maxAttempts}
          AND expires_at > clock_timestamp() FOR UPDATE
      `);
      if (!otp) return false;
      if (!timingSafeEqual(otp.hash, this.hash(email, code))) {
        await tx.execute(sql`
          UPDATE email_otps SET attempts = attempts + 1,
            used_at = CASE WHEN attempts + 1 >= ${maxAttempts} THEN clock_timestamp() END
          WHERE user_id = ${user.id}
        `);
        return false;
      }
      await tx.execute(
        sql`UPDATE email_otps SET used_at = clock_timestamp() WHERE user_id = ${user.id}`,
      );
      await tx.execute(
        sql`UPDATE users SET email_verified_at = clock_timestamp() WHERE id = ${user.id}`,
      );
      const [selection] = await tx.execute<{
        academic: unknown;
      }>(sql`SELECT registration_academic AS academic
        FROM users WHERE id = ${user.id}`);
      if (selection?.academic) {
        await enqueue(tx, {
          subject: identityStudentVerified,
          envelope: {
            event_id: randomUUID(),
            entity_id: user.id,
            version: 1,
            payload: studentVerifiedPayload.parse({
              userId: user.id,
              academic: selection.academic,
            }),
          },
          trace: {},
        });
        await tx.execute(
          sql`UPDATE users SET registration_academic = NULL WHERE id = ${user.id}`,
        );
      }
      const [grant] = await tx.execute<{
        schoolId: string;
        issuerId: string;
      }>(sql`
        DELETE FROM pending_signup_school_grants WHERE user_id = ${user.id}
        RETURNING school_id AS "schoolId", issuer_id AS "issuerId"
      `);
      if (grant)
        await enqueue(tx, {
          subject: identitySignupSchoolGranted,
          envelope: {
            event_id: randomUUID(),
            entity_id: user.id,
            version: 1,
            payload: identitySignupSchoolGrant.parse({
              ...grant,
              userId: user.id,
            }),
          },
          trace: {},
        });
      return true;
    });
  }
}
