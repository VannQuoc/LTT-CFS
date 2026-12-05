import { createHmac } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type {
  CredentialAction,
  CredentialRequestLimits,
  RequestLimit,
} from '../application/credential-mail.js';

export class PgCredentialRequestLimits implements CredentialRequestLimits {
  private readonly db: DbSession;
  private readonly key: string;

  constructor(db: DbSession, key: string) {
    if (!key) throw new Error('Thiếu khóa băm bộ đếm thông tin xác thực.');
    this.db = db;
    this.key = key;
  }

  private hash(action: CredentialAction, value: string) {
    return createHmac('sha256', this.key)
      .update(action)
      .update('\0')
      .update(value)
      .digest();
  }

  async clearAccount(userId: string, email: string) {
    await this.db.execute(sql`
      DELETE FROM credential_request_limits WHERE key_hash IN (
        ${this.hash('mfa-start', userId)}, ${this.hash('mfa-confirm', userId)},
        ${this.hash('mfa-verify', userId)}, ${this.hash('password_reset', `account:${email}`)}
      )
    `);
  }

  async take(
    action: CredentialAction,
    value: string,
    { maxRequests, windowSeconds }: RequestLimit,
  ) {
    const keyHash = this.hash(action, value);
    const expired = sql`credential_request_limits.expires_at <= clock_timestamp()`;
    const rows = await this.db.execute(sql`
      INSERT INTO credential_request_limits (key_hash, expires_at, hits)
      VALUES (${keyHash}, clock_timestamp() + make_interval(secs => ${windowSeconds}::double precision), 1)
      ON CONFLICT (key_hash) DO UPDATE SET
        expires_at = CASE WHEN ${expired}
          THEN clock_timestamp() + make_interval(secs => ${windowSeconds}::double precision)
          ELSE credential_request_limits.expires_at END,
        hits = CASE WHEN ${expired} THEN 1 ELSE credential_request_limits.hits + 1 END
      WHERE ${expired} OR credential_request_limits.hits < ${maxRequests}
      RETURNING 1
    `);
    return rows.length === 1;
  }

  async pruneExpired(limit: number) {
    const rows = await this.db.execute(sql`
      WITH expired AS (
        SELECT key_hash FROM credential_request_limits
        WHERE expires_at <= statement_timestamp()
        ORDER BY expires_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM credential_request_limits USING expired
      WHERE credential_request_limits.key_hash = expired.key_hash
      RETURNING 1
    `);
    return rows.length;
  }
}
