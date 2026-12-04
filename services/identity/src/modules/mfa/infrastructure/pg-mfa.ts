import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { SessionActor } from '../../sessions/domain/session.js';
import type { Factor, MfaSession, MfaStore } from '../application/mfa.js';

export class PgMfa implements MfaStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  withSession<T>(
    actor: SessionActor,
    run: (session: MfaSession) => Promise<T>,
  ) {
    const { userId, sessionId } = actor;
    return this.#db.transaction(async (tx) => {
      const [user] = await tx.execute<{ platformAdmin: boolean }>(sql`
        SELECT platform_admin AS "platformAdmin" FROM users
        WHERE id = ${userId} AND status IN ('active', 'pending_erasure') FOR UPDATE
      `);
      if (!user) return;
      const [session] = await tx.execute<{
        createdMs: number;
        verifiedMs: number | null;
        nowMs: number;
      }>(sql`
        SELECT (extract(epoch FROM created_at) * 1000)::float8 AS "createdMs",
          (extract(epoch FROM mfa_verified_at) * 1000)::float8 AS "verifiedMs",
          (extract(epoch FROM clock_timestamp()) * 1000)::float8 AS "nowMs"
        FROM sessions WHERE id = ${sessionId} AND user_id = ${userId}
          AND revoked_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE
      `);
      if (!session) return;
      const [stored] = await tx.execute<
        Omit<Factor, 'lastCounter' | 'enrollmentExpiresAt'> & {
          lastCounter: string | null;
          enrollmentExpiresMs: number | null;
        }
      >(sql`
        SELECT secret_enc AS "secretEnc", digits, period_seconds AS "periodSeconds",
          enrollment_session_id AS "enrollmentSessionId",
          (extract(epoch FROM enrollment_expires_at) * 1000)::float8 AS "enrollmentExpiresMs",
          last_counter::text AS "lastCounter"
        FROM mfa_factors WHERE user_id = ${userId}
      `);
      const now = new Date(session.nowMs);
      const factor = stored && {
        ...stored,
        enrollmentExpiresAt:
          stored.enrollmentExpiresMs === null
            ? null
            : new Date(stored.enrollmentExpiresMs),
        lastCounter: BigInt(stored.lastCounter ?? '-1'),
      };
      return run({
        now,
        createdAt: new Date(session.createdMs),
        verifiedAt:
          session.verifiedMs === null ? null : new Date(session.verifiedMs),
        ...user,
        factor,
        async stage(next) {
          await tx.execute(sql`
            INSERT INTO mfa_factors (user_id, kind, secret_enc, digits, period_seconds,
              enrollment_session_id, enrollment_expires_at)
            VALUES (${userId}, 'totp', ${next.secretEnc}, ${next.digits}, ${next.periodSeconds},
              ${sessionId}, ${next.enrollmentExpiresAt})
            ON CONFLICT (user_id) DO UPDATE SET secret_enc = excluded.secret_enc,
              digits = excluded.digits, period_seconds = excluded.period_seconds,
              enrollment_session_id = excluded.enrollment_session_id,
              enrollment_expires_at = excluded.enrollment_expires_at
            WHERE mfa_factors.enrollment_session_id IS NOT NULL
          `);
        },
        async activate(counter, codeHashes) {
          await tx.execute(sql`
            UPDATE mfa_factors SET enrollment_session_id = NULL, enrollment_expires_at = NULL,
              last_counter = ${counter.toString()}, last_used_at = ${now} WHERE user_id = ${userId}
          `);
          for (const hash of codeHashes) {
            await tx.execute(
              sql`INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (${userId}, ${hash})`,
            );
          }
        },
        async consume(hash) {
          const consumed = await tx.execute(sql`
            UPDATE mfa_recovery_codes SET used_at = ${now}
            WHERE user_id = ${userId} AND code_hash = ${hash} AND used_at IS NULL RETURNING 1
          `);
          return consumed.length === 1;
        },
        async useTotp(counter) {
          await tx.execute(sql`
            UPDATE mfa_factors SET last_counter = ${counter.toString()}, last_used_at = ${now}
            WHERE user_id = ${userId}
          `);
        },
        async markVerified() {
          await tx.execute(
            sql`UPDATE sessions SET mfa_verified_at = ${now} WHERE id = ${sessionId}`,
          );
        },
      });
    });
  }
}
