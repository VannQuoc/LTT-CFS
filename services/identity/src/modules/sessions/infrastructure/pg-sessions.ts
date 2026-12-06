import { randomUUID } from 'node:crypto';
import { identitySessionRevoked } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type {
  LockedRefreshSession,
  NewSession,
  RefreshTransaction,
  SessionStore,
} from '../application/sessions.js';
import type {
  SessionActor,
  SessionDevice,
  SessionGrant,
  SessionPolicy,
} from '../domain/session.js';

export function activeActor({ userId, sessionId }: SessionActor) {
  return sql`
    EXISTS (
      SELECT 1 FROM sessions AS actor JOIN users ON users.id = actor.user_id
      WHERE actor.id = ${sessionId} AND actor.user_id = ${userId}
        AND actor.revoked_at IS NULL AND actor.expires_at > statement_timestamp()
        AND users.status IN ('active', 'pending_erasure')
    )
  `;
}

async function enqueueRevocations(
  tx: DbSession,
  rows: readonly { id: string }[],
  revokedAt: Date,
) {
  for (const { id } of rows) {
    await enqueue(tx, {
      subject: identitySessionRevoked,
      envelope: {
        event_id: randomUUID(),
        entity_id: id,
        version: 1,
        payload: { revokedAt: revokedAt.toISOString() },
      },
      trace: {},
    });
  }
}

// The caller holds the account lock and commits this with the credential change.
export async function revokeAllSessions(tx: DbSession, userId: string) {
  const revoked = await tx.execute<{ id: string; revokedMs: number }>(sql`
    WITH moment AS MATERIALIZED (
      SELECT date_trunc('milliseconds', clock_timestamp()) AS revoked_at
    )
    UPDATE sessions SET revoked_at = moment.revoked_at, current_token_enc = NULL
    FROM moment WHERE user_id = ${userId} AND sessions.revoked_at IS NULL
    RETURNING id, (extract(epoch FROM sessions.revoked_at) * 1000)::float8 AS "revokedMs"
  `);
  const [first] = revoked;
  if (first) await enqueueRevocations(tx, revoked, new Date(first.revokedMs));
}

export class PgSessions implements SessionStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  async listDevices(
    actor: SessionActor,
    cursor: string | undefined,
    limit: number,
  ) {
    const before = cursor
      ? sql`AND (created_at, id) < (
          SELECT created_at, id FROM sessions WHERE id = ${cursor}
            AND user_id = ${actor.userId}
        )`
      : sql``;
    type Row = {
      id: string;
      device: string;
      createdMs: number;
      expiresMs: number;
    };
    const rows = await this.#db.execute<Row | { id: null }>(sql`
      SELECT id, device,
        (extract(epoch FROM created_at) * 1000)::float8 AS "createdMs",
        (extract(epoch FROM expires_at) * 1000)::float8 AS "expiresMs"
      FROM (SELECT 1 WHERE ${activeActor(actor)}) AS authorized
      LEFT JOIN LATERAL (
        SELECT id, device, created_at, expires_at FROM sessions
        WHERE user_id = ${actor.userId}
          AND revoked_at IS NULL AND expires_at > statement_timestamp()
          ${before}
        ORDER BY created_at DESC, id DESC LIMIT ${limit}
      ) AS page ON true
      ORDER BY created_at DESC, id DESC
    `);
    if (rows.length === 0) return;
    return rows
      .filter((row): row is Row => row.id !== null)
      .map(({ id, device, createdMs, expiresMs }): SessionDevice => ({
        sessionId: id,
        device,
        createdAt: new Date(createdMs).toISOString(),
        expiresAt: new Date(expiresMs).toISOString(),
        current: id === actor.sessionId,
      }));
  }

  revokeDevice(actor: SessionActor, targetId: string) {
    return this.#db.transaction(async (tx) => {
      const [user] = await tx.execute<{ status: string }>(sql`
        SELECT status FROM users WHERE id = ${actor.userId} FOR UPDATE
      `);
      if (user?.status !== 'active' && user?.status !== 'pending_erasure')
        return 'invalid_session';
      const [actorStatus] = await tx.execute<{ active: boolean }>(
        sql`SELECT ${activeActor(actor)} AS active`,
      );
      if (!actorStatus?.active) return 'invalid_session';

      const [target] = await tx.execute<{ revoked: boolean }>(sql`
        SELECT revoked_at IS NOT NULL AS revoked FROM sessions
        WHERE id = ${targetId} AND user_id = ${actor.userId} FOR UPDATE
      `);
      if (!target) return 'session_not_found';
      if (!target.revoked) {
        const rows = await tx.execute<{ id: string; revokedMs: number }>(sql`
          UPDATE sessions SET revoked_at = date_trunc('milliseconds', clock_timestamp()),
            current_token_enc = NULL
          WHERE id = ${targetId} RETURNING id,
            (extract(epoch FROM revoked_at) * 1000)::float8 AS "revokedMs"
        `);
        const [row] = rows;
        if (!row) throw new Error('Không cập nhật được phiên.');
        await enqueueRevocations(tx, rows, new Date(row.revokedMs));
      }
      return 'revoked';
    });
  }

  open<T>(
    {
      userId,
      credentialVersion,
      device,
      refreshHash,
    }: NewSession & {
      refreshHash: Buffer;
    },
    policy: SessionPolicy,
    issue: (session: SessionGrant) => T,
  ) {
    return this.#db.transaction(async (tx) => {
      // Account mutations and session writers take this lock before session rows.
      const [user] = await tx.execute<{ version: number; status: string }>(sql`
        SELECT credential_version AS version, status FROM users
        WHERE id = ${userId} FOR UPDATE
      `);
      if (
        (user?.status !== 'active' && user?.status !== 'pending_erasure') ||
        user.version !== credentialVersion
      )
        return;

      const sessionId = randomUUID();
      const [session] = await tx.execute<{
        nowMs: number;
        expiresMs: number;
      }>(sql`
        INSERT INTO sessions
          (id, user_id, family_id, current_hash, device, created_at, expires_at)
        SELECT ${sessionId}::uuid, ${userId}::uuid, ${sessionId}::uuid, ${refreshHash}::bytea, ${device},
          moment, moment + ${policy.ttlDays}::double precision * interval '24 hours'
        FROM (SELECT date_trunc('milliseconds', clock_timestamp()) AS moment) AS clock
        RETURNING (extract(epoch FROM created_at) * 1000)::float8 AS "nowMs",
          (extract(epoch FROM expires_at) * 1000)::float8 AS "expiresMs"
      `);
      if (!session) throw new Error('Không tạo được phiên.');
      const now = new Date(session.nowMs);

      const evicted = await tx.execute<{ id: string }>(sql`
        WITH overflow AS (
          SELECT id FROM sessions
          WHERE user_id = ${userId} AND id <> ${sessionId}
            AND revoked_at IS NULL AND expires_at > ${now}
          ORDER BY created_at DESC, id DESC
          OFFSET ${policy.maxDevices - 1}
        )
        UPDATE sessions SET revoked_at = ${now}, current_token_enc = NULL
        FROM overflow WHERE sessions.id = overflow.id RETURNING sessions.id
      `);
      await enqueueRevocations(tx, evicted, now);
      return issue({
        now,
        expiresAt: new Date(session.expiresMs),
        userId,
        sessionId,
      });
    });
  }

  withRefresh<T>(
    hash: Buffer,
    use: (session: LockedRefreshSession, tx: RefreshTransaction) => Promise<T>,
  ) {
    return this.#db.transaction(async (tx) => {
      const [candidate] = await tx.execute<{ id: string; userId: string }>(sql`
        SELECT id, user_id AS "userId" FROM sessions
        WHERE current_hash = ${hash} OR previous_hash = ${hash}
      `);
      if (!candidate) return;

      // Account lock first, matching open and account-wide revocations.
      const [user] = await tx.execute<{ status: string }>(sql`
        SELECT status FROM users WHERE id = ${candidate.userId} FOR UPDATE
      `);
      if (user?.status !== 'active' && user?.status !== 'pending_erasure')
        return;

      const [row] = await tx.execute<{
        familyId: string;
        currentHash: Buffer;
        previousHash: Buffer | null;
        encryptedToken: Buffer | null;
        graceUntilMs: number | null;
        expiresMs: number;
        nowMs: number;
      }>(sql`
        WITH locked AS MATERIALIZED (
          SELECT family_id, current_hash, previous_hash, current_token_enc,
            grace_until, expires_at FROM sessions
          WHERE id = ${candidate.id} AND revoked_at IS NULL FOR UPDATE
        )
        SELECT family_id AS "familyId", current_hash AS "currentHash",
          previous_hash AS "previousHash", current_token_enc AS "encryptedToken",
          (extract(epoch FROM grace_until) * 1000)::float8 AS "graceUntilMs",
          (extract(epoch FROM expires_at) * 1000)::float8 AS "expiresMs",
          (extract(epoch FROM date_trunc('milliseconds', clock_timestamp())) * 1000)::float8 AS "nowMs"
        FROM locked
      `);
      if (!row || row.expiresMs <= row.nowMs) return;

      const { familyId, expiresMs, nowMs, ...tokens } = row;
      const now = new Date(nowMs);
      return use(
        {
          ...tokens,
          now,
          expiresAt: new Date(expiresMs),
          sessionId: candidate.id,
          userId: candidate.userId,
        },
        {
          rotate: async ({ hash: nextHash, graceUntil, encryptedToken }) => {
            await tx.execute(sql`
              UPDATE sessions SET previous_hash = current_hash,
                current_hash = ${nextHash}, rotated_at = ${now},
                grace_until = ${graceUntil}, current_token_enc = ${encryptedToken}
              WHERE id = ${candidate.id}
            `);
          },
          revokeFamily: async () => {
            const revoked = await tx.execute<{ id: string }>(sql`
              UPDATE sessions SET revoked_at = ${now}, current_token_enc = NULL
              WHERE family_id = ${familyId} AND user_id = ${candidate.userId}
                AND revoked_at IS NULL RETURNING id
            `);
            await enqueueRevocations(tx, revoked, now);
            await tx.execute(sql`
              INSERT INTO session_reuse_alerts (family_id, user_id, retry_after)
              VALUES (${familyId}, ${candidate.userId}, ${now})
              ON CONFLICT (family_id) DO NOTHING
            `);
          },
        },
      );
    });
  }

  async pruneRefreshTokens(batchSize: number) {
    const cleared = await this.#db.execute(sql`
      WITH expired AS (
        SELECT id FROM sessions
        WHERE current_token_enc IS NOT NULL AND grace_until <= statement_timestamp()
        ORDER BY grace_until, id LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
      )
      UPDATE sessions SET current_token_enc = NULL
      FROM expired WHERE sessions.id = expired.id RETURNING sessions.id
    `);
    return cleared.length;
  }

  // The runtime mail adapter resolves the address and deduplicates by family ID.
  deliverReuseAlert(
    send: (alert: { familyId: string; userId: string }) => Promise<void>,
    retryAfterSeconds: number,
  ) {
    return this.#db.transaction(async (tx) => {
      const [alert] = await tx.execute<{
        familyId: string;
        userId: string;
      }>(sql`
        SELECT family_id AS "familyId", user_id AS "userId" FROM session_reuse_alerts
        WHERE retry_after <= statement_timestamp()
        ORDER BY retry_after, family_id LIMIT 1 FOR UPDATE SKIP LOCKED
      `);
      if (!alert) return 'idle';
      try {
        await send(alert);
      } catch {
        await tx.execute(sql`
          UPDATE session_reuse_alerts SET retry_after = clock_timestamp() +
            ${retryAfterSeconds}::double precision * interval '1 second'
          WHERE family_id = ${alert.familyId}
        `);
        return 'retry';
      }
      await tx.execute(
        sql`DELETE FROM session_reuse_alerts WHERE family_id = ${alert.familyId}`,
      );
      return 'sent';
    });
  }
}
