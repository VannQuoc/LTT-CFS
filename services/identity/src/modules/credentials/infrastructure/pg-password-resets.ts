import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { revokeAllSessions } from '../../sessions/infrastructure/pg-sessions.js';
import type { CredentialMail } from '../application/credential-mail.js';
import type { PasswordResetStore } from '../application/password-reset.js';
import type { ResetToken } from '../domain/reset-token.js';

// Token đặt lại là 256 bit ngẫu nhiên; HMAC có khoá (như OTP) để bản băm trong DB vô dụng nếu lộ riêng DB.
function digest(key: string, secret: string) {
  return createHmac('sha256', key)
    .update('password_reset\0')
    .update(secret)
    .digest();
}

async function readUsableReset(
  db: DbSession,
  key: string,
  { selector, secret }: ResetToken,
) {
  const [row] = await db.execute<{ userId: string; hash: Buffer }>(sql`
    SELECT users.id AS "userId", resets.token_hash AS hash
    FROM password_resets AS resets JOIN users ON users.id = resets.user_id
    WHERE resets.selector = ${selector} AND resets.used_at IS NULL
      AND resets.expires_at > clock_timestamp() AND users.status IN ('active', 'pending_erasure')
      AND resets.credential_version = users.credential_version
  `);
  if (row && timingSafeEqual(row.hash, digest(key, secret))) return row.userId;
}

export class PgPasswordResets implements PasswordResetStore {
  private readonly db: ServiceDatabase;
  private readonly key: string;

  constructor(db: ServiceDatabase, key: string) {
    if (!key) throw new Error('Thiếu khóa băm token đặt lại mật khẩu.');
    this.key = key;
    this.db = db;
  }

  async queue(email: string, ttlMinutes: number) {
    await this.db.execute(sql`
      INSERT INTO password_reset_requests (user_id, credential_version, expires_at)
      SELECT id, credential_version, clock_timestamp() + ${ttlMinutes}::double precision * interval '1 minute'
      FROM users WHERE email = ${email} AND status IN ('active', 'pending_erasure')
        AND (password_hash IS NOT NULL OR email_verified_at IS NOT NULL)
      FOR NO KEY UPDATE
      ON CONFLICT (user_id) DO UPDATE SET credential_version = excluded.credential_version,
        expires_at = excluded.expires_at
    `);
  }

  issueNext(ttlMinutes: number) {
    return this.db.transaction(async (tx) => {
      const [job] = await tx.execute<{
        userId: string;
        version: number;
        expired: boolean;
      }>(sql`
        WITH next AS (
          SELECT jobs.user_id FROM password_reset_requests AS jobs
          JOIN users ON users.id = jobs.user_id
          ORDER BY jobs.expires_at, jobs.user_id LIMIT 1 FOR NO KEY UPDATE OF users SKIP LOCKED
        )
        DELETE FROM password_reset_requests AS jobs USING next
        WHERE jobs.user_id = next.user_id
        RETURNING jobs.user_id AS "userId", credential_version AS version,
          expires_at <= clock_timestamp() AS expired
      `);
      if (!job || job.expired) return;
      const [user] = await tx.execute<{
        email: string;
        googleOnly: boolean;
      }>(sql`
        SELECT email, password_hash IS NULL AS "googleOnly" FROM users
        WHERE id = ${job.userId} AND credential_version = ${job.version}
          AND status IN ('active', 'pending_erasure')
          AND (password_hash IS NOT NULL OR email_verified_at IS NOT NULL)
        FOR NO KEY UPDATE
      `);
      if (!user) return;

      const selector = randomUUID();
      const secret = randomBytes(32).toString('base64url');
      await tx.execute(sql`
        INSERT INTO password_resets (user_id, selector, token_hash, credential_version, expires_at)
        VALUES (${job.userId}, ${selector}, ${digest(this.key, secret)}, ${job.version},
          clock_timestamp() + ${ttlMinutes}::double precision * interval '1 minute')
      `);
      return { ...user, token: `${selector}.${secret}` };
    });
  }

  async pruneExpired(retentionDays: number, batchSize: number) {
    await this.db.execute(sql`
      WITH expired AS (
        SELECT selector FROM password_resets WHERE least(expires_at, used_at) <=
          statement_timestamp() - ${retentionDays}::double precision * interval '24 hours'
        ORDER BY least(expires_at, used_at) LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM password_resets USING expired WHERE password_resets.selector = expired.selector
    `);
  }

  async invalidate({ selector }: ResetToken) {
    await this.db.execute(sql`
      UPDATE password_resets SET used_at = clock_timestamp()
      WHERE selector = ${selector} AND used_at IS NULL
    `);
  }

  async canConfirm(token: ResetToken) {
    return (await readUsableReset(this.db, this.key, token)) !== undefined;
  }

  confirm(token: ResetToken, passwordHash: string) {
    return this.db.transaction(async (tx) => {
      const owner = await readUsableReset(tx, this.key, token);
      if (!owner) return false;
      await tx.execute(
        sql`SELECT id FROM users WHERE id = ${owner} FOR UPDATE`,
      );
      if ((await readUsableReset(tx, this.key, token)) !== owner) return false;

      await tx.execute(sql`
        UPDATE users SET password_hash = ${passwordHash}, credential_version = credential_version + 1
        WHERE id = ${owner}
      `);
      await tx.execute(sql`
        UPDATE password_resets SET used_at = clock_timestamp()
        WHERE user_id = ${owner} AND used_at IS NULL
      `);
      await revokeAllSessions(tx, owner);
      await tx.execute(sql`
        INSERT INTO password_changed_alerts (id, user_id, retry_after)
        VALUES (${randomUUID()}, ${owner}, clock_timestamp())
      `);
      return true;
    });
  }

  deliverChangedAlert(mail: CredentialMail, retryAfterSeconds: number) {
    return this.db.transaction(async (tx) => {
      const [alert] = await tx.execute<{
        deliveryId: string;
        email: string;
      }>(sql`
        SELECT alerts.id AS "deliveryId", users.email FROM password_changed_alerts AS alerts
        JOIN users ON users.id = alerts.user_id
        WHERE alerts.retry_after <= statement_timestamp()
        ORDER BY alerts.retry_after, alerts.id LIMIT 1 FOR UPDATE OF alerts SKIP LOCKED
      `);
      if (!alert) return 'idle';
      try {
        await mail.send({ kind: 'password_changed', ...alert });
      } catch {
        await tx.execute(sql`
          UPDATE password_changed_alerts SET retry_after = clock_timestamp() +
            ${retryAfterSeconds}::double precision * interval '1 second'
          WHERE id = ${alert.deliveryId}
        `);
        return 'retry';
      }
      await tx.execute(
        sql`DELETE FROM password_changed_alerts WHERE id = ${alert.deliveryId}`,
      );
      return 'sent';
    });
  }
}
