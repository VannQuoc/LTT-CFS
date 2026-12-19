import { randomUUID } from 'node:crypto';
import {
  erasureParticipants,
  identityErasureLogged,
  identityErasureLoggedPayload,
  identityUserErased,
  identityUserErasedPayload,
  maxAccessTokenTtlSeconds,
  settingsRegistry,
} from '@ltt/contracts';
import type { ErasureLedgerEntry, ErasureParticipant } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { PgAuthThrottle } from '../../credentials/infrastructure/pg-auth-throttle.js';
import { PgCredentialRequestLimits } from '../../credentials/infrastructure/pg-credential-request-limits.js';
import { fresh } from '../../mfa/domain/fresh.js';
import type { SessionActor } from '../../sessions/domain/session.js';
import {
  activeActor,
  revokeAllSessions,
} from '../../sessions/infrastructure/pg-sessions.js';
import {
  canCancelErasure,
  requestErasureDecision,
} from '../application/erasure.js';
import type { ErasureOperation } from '../application/erasure.js';
import { latestErasureEntries } from '../domain/reconcile.js';

type LogRow = { id: string; requestedAt: Date; dueAt: Date };
const none = { status: 'none', dueAt: null } as const;

function pending(dueAt: Date) {
  return { status: 'pending', dueAt: dueAt.toISOString() } as const;
}

async function openLog(tx: DbSession, userId: string) {
  const [row] = await tx.execute<{
    id: string;
    requestedMs: number;
    dueMs: number;
  }>(sql`
    SELECT id, (extract(epoch FROM requested_at) * 1000)::float8 AS "requestedMs",
      (extract(epoch FROM due_at) * 1000)::float8 AS "dueMs"
    FROM erasure_log WHERE user_id = ${userId} AND cancelled_at IS NULL AND erased_at IS NULL
    FOR UPDATE
  `);
  if (!row) return;
  return {
    id: row.id,
    requestedAt: new Date(row.requestedMs),
    dueAt: new Date(row.dueMs),
  } satisfies LogRow;
}

async function record(tx: DbSession, entry: ErasureLedgerEntry) {
  const [row] = await tx.execute<{ version: string }>(sql`
    INSERT INTO erasure_log_versions (user_id, version) VALUES (${entry.userId}, 1)
    ON CONFLICT (user_id) DO UPDATE SET version = erasure_log_versions.version + 1
    RETURNING version::text
  `);
  if (!row) throw new Error('Thiếu phiên bản nhật ký xoá.');
  const version = Number(row.version);
  if (!Number.isSafeInteger(version))
    throw new Error('Phiên bản nhật ký xoá vượt giới hạn.');
  await enqueue(tx, {
    subject: identityErasureLogged,
    envelope: {
      event_id: randomUUID(),
      entity_id: entry.userId,
      version,
      payload: identityErasureLoggedPayload.parse(entry),
    },
    trace: {},
  });
}

async function addRequest(
  tx: DbSession,
  userId: string,
  at: Date,
  dueAt: Date,
) {
  await tx.execute(sql`
    INSERT INTO erasure_log (user_id, requested_at, due_at)
    VALUES (${userId}, ${at}, ${dueAt})
  `);
}

async function emitErasure(tx: DbSession, userId: string) {
  await enqueue(tx, {
    subject: identityUserErased,
    envelope: {
      event_id: randomUUID(),
      entity_id: userId,
      version: 1,
      payload: identityUserErasedPayload.parse({ userId }),
    },
    trace: {},
  });
}

export class PgErasure {
  private readonly db: ServiceDatabase;
  private readonly hashKey: string;
  private readonly clock: () => Date;

  private readonly mediaEnabled: boolean;
  private readonly campusEnabled: boolean;
  private readonly messagingEnabled: boolean;
  private readonly scanMultiplier: () => number;

  constructor(
    db: ServiceDatabase,
    hashKey: string,
    clock = () => new Date(),
    mediaEnabled = false,
    campusEnabled = false,
    scanMultiplier = () =>
      settingsRegistry['identity.erasure.scanMultiplier'].default,
    messagingEnabled = false,
  ) {
    this.mediaEnabled = mediaEnabled;
    this.campusEnabled = campusEnabled;
    this.messagingEnabled = messagingEnabled;
    this.db = db;
    this.hashKey = hashKey;
    this.clock = clock;
    this.scanMultiplier = scanMultiplier;
  }

  private async withActor(
    actor: SessionActor,
    apply: (
      tx: DbSession,
      user: { status: string; platformAdmin: boolean; createdAt: Date },
    ) => ReturnType<ErasureOperation>,
  ): ReturnType<ErasureOperation> {
    return this.db.transaction(async (tx) => {
      const [user] = await tx.execute<{
        status: string;
        platformAdmin: boolean;
      }>(sql`
        SELECT status, platform_admin AS "platformAdmin"
        FROM users WHERE id = ${actor.userId} FOR UPDATE
      `);
      if (!user) return 'p1.invalid_session';
      const [session] = await tx.execute<{ createdMs: number }>(sql`
        SELECT (extract(epoch FROM created_at) * 1000)::float8 AS "createdMs" FROM sessions WHERE id = ${actor.sessionId}
          AND ${activeActor(actor)}
      `);
      return session
        ? apply(tx, { ...user, createdAt: new Date(session.createdMs) })
        : 'p1.invalid_session';
    });
  }

  state: ErasureOperation = async (actor) => {
    const [row] = await this.db.execute<{
      status: string;
      dueMs: number | null;
    }>(sql`
      SELECT users.status, (extract(epoch FROM erasure_log.due_at) * 1000)::float8 AS "dueMs"
      FROM users LEFT JOIN erasure_log ON erasure_log.user_id = users.id
        AND cancelled_at IS NULL AND erased_at IS NULL
      WHERE users.id = ${actor.userId} AND ${activeActor(actor)}
    `);
    if (!row) return 'p1.invalid_session';
    if (row.status !== 'pending_erasure') return none;
    if (row.dueMs === null) throw new Error('Thiếu yêu cầu xoá đang mở.');
    return pending(new Date(row.dueMs));
  };

  request(actor: SessionActor, reauthMinutes: number, delayDays: number) {
    return this.withActor(actor, async (tx, user) => {
      const now = this.clock();
      const decision = requestErasureDecision(
        user,
        fresh(user.createdAt, now, reauthMinutes),
      );
      const { userId } = actor;
      if (decision === 'pending') {
        const row = await openLog(tx, userId);
        if (!row) throw new Error('Thiếu yêu cầu xoá đang mở.');
        return pending(row.dueAt);
      }
      if (decision !== 'request') return decision;

      const dueAt = new Date(now.getTime() + delayDays * 86_400_000);
      await addRequest(tx, userId, now, dueAt);
      await tx.execute(
        sql`UPDATE users SET status = 'pending_erasure' WHERE id = ${userId}`,
      );
      await revokeAllSessions(tx, userId);
      await record(tx, {
        userId,
        action: 'requested',
        at: now.toISOString(),
        dueAt: dueAt.toISOString(),
      });
      return pending(dueAt);
    });
  }

  cancel: ErasureOperation = (actor) =>
    this.withActor(actor, async (tx, user) => {
      if (!canCancelErasure(user.status)) return 'p1.not_found';
      const { userId } = actor;
      const row = await openLog(tx, userId);
      if (!row) throw new Error('Thiếu yêu cầu xoá đang mở.');
      const now = this.clock();
      await tx.execute(
        sql`UPDATE erasure_log SET cancelled_at = ${now} WHERE id = ${row.id}`,
      );
      await tx.execute(
        sql`UPDATE users SET status = 'active' WHERE id = ${userId}`,
      );
      await record(tx, {
        userId,
        action: 'cancelled',
        at: now.toISOString(),
        dueAt: row.dueAt.toISOString(),
      });
      return none;
    });

  private async erase(
    tx: DbSession,
    userId: string,
    email: string,
    at: Date,
    emittedAt: Date,
  ) {
    await revokeAllSessions(tx, userId);
    await tx.execute(sql`
      INSERT INTO erased_session_revocations (id, revoked_at)
      SELECT id, revoked_at FROM sessions WHERE user_id = ${userId}
        AND revoked_at >= statement_timestamp() - ${maxAccessTokenTtlSeconds} * interval '1 second'
    `);

    // Xoá luồng liên kết Google và mã khôi phục MFA qua khoá ngoại.
    await tx.execute(sql`DELETE FROM mfa_factors WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM sessions WHERE user_id = ${userId}`);
    await tx.execute(
      sql`DELETE FROM oauth_identities WHERE user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM session_reuse_alerts WHERE user_id = ${userId}`,
    );
    await tx.execute(sql`DELETE FROM email_otps WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM pending_signup_school_grants
      WHERE user_id = ${userId} OR issuer_id = ${userId}`);
    await tx.execute(
      sql`DELETE FROM password_resets WHERE user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM password_reset_requests WHERE user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM password_changed_alerts WHERE user_id = ${userId}`,
    );
    await new PgAuthThrottle(tx, this.hashKey).clearAccount(email);
    await tx.execute(
      sql`DELETE FROM signup_invites WHERE issuer_id = ${userId}`,
    );
    await new PgCredentialRequestLimits(tx, this.hashKey).clearAccount(
      userId,
      email,
    );
    await tx.execute(sql`
      UPDATE users SET status = 'erased', email = ${`erased+${userId}@erased.invalid`},
        display_name = DEFAULT, email_verified_at = NULL, password_hash = NULL,
          appearance_preferences = NULL, platform_admin = false, registration_academic = NULL
      WHERE id = ${userId}
    `);
    await tx.execute(sql`
      UPDATE erasure_log SET erased_at = ${at}, last_emitted_at = ${emittedAt}
      WHERE user_id = ${userId} AND cancelled_at IS NULL AND erased_at IS NULL
    `);
    await emitErasure(tx, userId);
  }

  async eraseDue(now: Date, batchSize: number) {
    const maxAttempts = batchSize * this.scanMultiplier();
    let count = 0;
    for (
      let attempt = 0;
      attempt < maxAttempts && count < batchSize;
      attempt++
    ) {
      const result = await this.db.transaction(async (tx) => {
        // Giữ thứ tự khoá tài khoản rồi nhật ký như khi yêu cầu hoặc huỷ.
        const [user] = await tx.execute<{ id: string; email: string }>(sql`
          SELECT users.id, users.email FROM erasure_log JOIN users ON users.id = user_id
          WHERE due_at <= ${now} AND cancelled_at IS NULL AND erased_at IS NULL
            AND users.status = 'pending_erasure'
          ORDER BY due_at, erasure_log.id LIMIT 1 FOR UPDATE OF users SKIP LOCKED
        `);
        if (!user) return 'empty';
        const row = await openLog(tx, user.id);
        if (!row || row.dueAt > now) return 'changed';
        await this.erase(tx, user.id, user.email, now, now);
        await record(tx, {
          userId: user.id,
          action: 'erased',
          at: now.toISOString(),
          dueAt: row.dueAt.toISOString(),
        });
        return 'erased';
      });
      if (result === 'empty') break;
      if (result === 'erased') count += 1;
    }
    await this.db.execute(sql`
      WITH expired AS (
        SELECT id FROM erased_session_revocations
        WHERE revoked_at < statement_timestamp() - ${maxAccessTokenTtlSeconds} * interval '1 second'
        ORDER BY revoked_at, id LIMIT ${batchSize} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM erased_session_revocations USING expired
      WHERE erased_session_revocations.id = expired.id
    `);
    return count;
  }

  async recordCompletion(userId: string, service: ErasureParticipant) {
    const [result] = await this.db.execute<{ erased: boolean }>(sql`
      WITH erased AS (
        SELECT id FROM users WHERE id = ${userId} AND status = 'erased'
      ), inserted AS (
        INSERT INTO erasure_completions (user_id, service, completed_at)
        SELECT id, ${service}, ${this.clock()} FROM erased
        ON CONFLICT (user_id, service) DO NOTHING
      )
      SELECT EXISTS (SELECT 1 FROM erased) AS erased
    `);
    return result?.erased === true;
  }

  async retryIncomplete(now: Date, before: Date, batchSize: number) {
    return this.db.transaction(async (tx) => {
      const participants = sql.join(
        erasureParticipants
          .filter((service) => service !== 'media' || this.mediaEnabled)
          .filter((service) => service !== 'campus' || this.campusEnabled)
          .filter((service) => service !== 'messaging' || this.messagingEnabled)
          .map((service) => sql`(${service}::text)`),
        sql`, `,
      );
      const due = await tx.execute<{ id: string; user_id: string }>(sql`
        SELECT log.id, log.user_id FROM erasure_log log
        JOIN users ON users.id = log.user_id
        WHERE log.erased_at IS NOT NULL AND log.last_emitted_at <= ${before}
          AND users.status = 'erased'
          AND EXISTS (
            SELECT 1 FROM (VALUES ${participants}) participant(service)
            WHERE NOT EXISTS (
              SELECT 1 FROM erasure_completions c
              WHERE c.user_id = log.user_id AND c.service = participant.service
            )
          )
        ORDER BY log.last_emitted_at, log.id LIMIT ${batchSize}
        FOR UPDATE OF log SKIP LOCKED
      `);
      for (const { id, user_id: userId } of due) {
        await emitErasure(tx, userId);
        await tx.execute(
          sql`UPDATE erasure_log SET last_emitted_at = ${now} WHERE id = ${id}`,
        );
      }
      return due.length;
    });
  }

  async reconcile(
    entries: readonly (ErasureLedgerEntry & { version?: number })[],
  ) {
    for (const { entry, request, version } of latestErasureEntries(entries)) {
      const { userId, action } = entry;
      const at = new Date(entry.at);
      await this.db.transaction(async (tx) => {
        const [user] = await tx.execute<{ status: string; email: string }>(sql`
          SELECT status, email FROM users WHERE id = ${userId} FOR UPDATE
        `);
        if (!user) return;
        await tx.execute(sql`
          INSERT INTO erasure_log_versions (user_id, version) VALUES (${userId}, ${version})
          ON CONFLICT (user_id) DO UPDATE SET version = greatest(erasure_log_versions.version, excluded.version)
        `);
        if (user.status === 'erased') return;
        const row = await openLog(tx, userId);
        if (action === 'cancelled') {
          if (
            user.status === 'pending_erasure' &&
            (!row || row.requestedAt <= at)
          ) {
            await tx.execute(
              sql`UPDATE users SET status = 'active' WHERE id = ${userId}`,
            );
            if (row)
              await tx.execute(
                sql`UPDATE erasure_log SET cancelled_at = ${at} WHERE id = ${row.id}`,
              );
          }
          if (request?.dueAt) {
            // Bản khôi phục có thể thiếu cả yêu cầu lẫn lần huỷ đã ghi ra ngoài.
            const requestedAt = new Date(request.at);
            await tx.execute(sql`
              INSERT INTO erasure_log (user_id, requested_at, due_at, cancelled_at)
              SELECT ${userId}, ${requestedAt}::timestamptz, ${new Date(request.dueAt)}::timestamptz, ${at}::timestamptz
              WHERE NOT EXISTS (
                SELECT 1 FROM erasure_log WHERE user_id = ${userId} AND requested_at = ${requestedAt}
              )
            `);
          }
          return;
        }
        if (action === 'requested') {
          const [newer] = await tx.execute(sql`
            SELECT 1 FROM erasure_log WHERE user_id = ${userId}
              AND (requested_at > ${at} OR cancelled_at >= ${at})
            LIMIT 1
          `);
          if (newer) return;
        }
        if (request?.dueAt) {
          const requestedAt = new Date(request.at);
          const dueAt = new Date(request.dueAt);
          if (!row) {
            await addRequest(tx, userId, requestedAt, dueAt);
          } else if (row.requestedAt < requestedAt) {
            await tx.execute(
              sql`UPDATE erasure_log SET cancelled_at = ${requestedAt} WHERE id = ${row.id}`,
            );
            await addRequest(tx, userId, requestedAt, dueAt);
          } else if (
            row.requestedAt.getTime() === requestedAt.getTime() &&
            row.dueAt.getTime() !== dueAt.getTime()
          ) {
            await tx.execute(
              sql`UPDATE erasure_log SET due_at = ${dueAt} WHERE id = ${row.id}`,
            );
          }
        }
        if (action === 'erased') {
          if (!row && !request?.dueAt) {
            await addRequest(tx, userId, at, new Date(entry.dueAt ?? entry.at));
          }
          await this.erase(tx, userId, user.email, at, this.clock());
        } else if (user.status !== 'pending_erasure') {
          await tx.execute(
            sql`UPDATE users SET status = 'pending_erasure' WHERE id = ${userId}`,
          );
          await revokeAllSessions(tx, userId);
        }
      });
    }
  }
}
