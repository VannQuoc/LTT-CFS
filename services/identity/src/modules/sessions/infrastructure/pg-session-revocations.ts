import { maxAccessTokenTtlSeconds } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type {
  RevocationPosition,
  SessionRevocationStore,
} from '../application/session-revocations.js';

export class PgSessionRevocations implements SessionRevocationStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  listRevocations(cursor: RevocationPosition | undefined, limit: number) {
    const before = cursor
      ? sql`AND (revoked_at, id) < (${cursor.revokedAt}::timestamptz, ${cursor.sessionId}::uuid)`
      : sql``;
    return this.#db.execute<RevocationPosition>(sql`
      SELECT id AS "sessionId",
        to_char(revoked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "revokedAt"
      FROM (
        SELECT id, revoked_at FROM sessions WHERE revoked_at IS NOT NULL
        UNION ALL
        SELECT id, revoked_at FROM erased_session_revocations
      ) AS revocations
      WHERE revoked_at IS NOT NULL AND revoked_at >= statement_timestamp()
        - ${maxAccessTokenTtlSeconds}::double precision * interval '1 second'
        ${before}
      ORDER BY revoked_at DESC, id DESC LIMIT ${limit}
    `);
  }

  async isRevoked(sessionId: string) {
    const [row] = await this.#db.execute<{ revoked: boolean }>(sql`
      SELECT revoked_at IS NOT NULL AS revoked FROM sessions WHERE id = ${sessionId}
    `);
    // Unknown or purged session IDs must not allow a sensitive operation.
    return row?.revoked ?? true;
  }
}
