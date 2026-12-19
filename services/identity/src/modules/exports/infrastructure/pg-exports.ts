import { randomUUID } from 'node:crypto';
import {
  exportCompleted,
  exportCompletedSubject,
  exportObjectKey,
  exportParticipants,
  identityExportRequested,
} from '@ltt/contracts';
import type { EventEnvelope, P1ProblemCode } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { ObjectStore } from '@ltt/object-store';
import type { MailTransport } from '../../credentials/application/credential-mail.js';
import { fresh } from '../../mfa/domain/fresh.js';
import type { SessionActor } from '../../sessions/domain/session.js';
import { activeActor } from '../../sessions/infrastructure/pg-sessions.js';
import { zipParts } from './zip.js';

type ExportRow = {
  id: string;
  status: 'pending' | 'ready' | 'cancelled';
  expiresAt: string;
};
type Policy = {
  requestDays: number;
  collectionHours: number;
  retentionDays: number;
  reauthMinutes: number;
  signedUrlSeconds: number;
  retrySeconds: number;
  operationSeconds: number;
};
type Store = Pick<
  ObjectStore,
  'putStream' | 'readStream' | 'presignGet' | 'deleteObject' | 'putObject'
>;
const fields = sql`id, status, to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"`;
const day = 86_400_000;
const serialize = (row: ExportRow) => ({
  id: row.id,
  status: row.status === 'ready' ? 'ready' : 'pending',
  expiresAt: row.expiresAt,
});
const encoder = new TextEncoder();

export class PgExports {
  private readonly db: ServiceDatabase;
  private readonly store: Store;
  private readonly policy: () => Policy;
  private readonly mail: MailTransport;
  private readonly signal: AbortSignal | undefined;
  private readonly campusEnabled: boolean;
  private readonly messagingEnabled: boolean;

  constructor(
    db: ServiceDatabase,
    store: Store,
    policy: () => Policy,
    mail: MailTransport,
    signal?: AbortSignal,
    campusEnabled = false,
    messagingEnabled = false,
  ) {
    this.db = db;
    this.store = store;
    this.policy = policy;
    this.mail = mail;
    this.signal = signal;
    this.campusEnabled = campusEnabled;
    this.messagingEnabled = messagingEnabled;
  }

  private async actor(tx: DbSession, actor: SessionActor) {
    const [user] = await tx.execute<{ email: string; status: string }>(sql`
      SELECT email, status FROM users WHERE id = ${actor.userId} FOR UPDATE
    `);
    if (user?.status !== 'active') return;
    const [session] = await tx.execute<{ createdMs: number }>(sql`
      SELECT (extract(epoch FROM created_at) * 1000)::float8 AS "createdMs"
      FROM sessions WHERE id = ${actor.sessionId} AND ${activeActor(actor)}
    `);
    if (session) return { ...user, ...session };
  }

  private async active(tx: DbSession, userId: string) {
    const [row] = await tx.execute<ExportRow>(sql`
      SELECT ${fields} FROM data_exports
      WHERE user_id = ${userId} AND status <> 'cancelled' AND expires_at > now()
    `);
    return row;
  }

  async state(actor: SessionActor) {
    return this.db.transaction(async (tx) => {
      if (!(await this.actor(tx, actor))) return 'p1.invalid_session' as const;
      const row = await this.active(tx, actor.userId);
      return row ? serialize(row) : ('p1.not_found' as const);
    });
  }

  async request(actor: SessionActor) {
    return this.db.transaction(async (tx) => {
      if (!(await this.actor(tx, actor))) return 'p1.invalid_session' as const;
      const { userId } = actor;
      const existing = await this.active(tx, userId);
      if (existing) return serialize(existing);
      const now = Date.now();
      const policy = this.policy();
      const [allowed] = await tx.execute(sql`
        INSERT INTO data_export_limits (user_id, next_request_at)
        VALUES (${userId}, ${new Date(now + policy.requestDays * day)})
        ON CONFLICT (user_id) DO UPDATE SET next_request_at = EXCLUDED.next_request_at
        WHERE data_export_limits.next_request_at <= now()
        RETURNING user_id
      `);
      if (!allowed) return 'p1.export_rate_limited' as const;
      await tx.execute(sql`
        UPDATE data_exports SET status = 'cancelled'
        WHERE user_id = ${userId} AND expires_at <= now()
      `);
      const id = randomUUID();
      const expires = new Date(now + policy.collectionHours * 3_600_000);
      const [row] = await tx.execute<ExportRow>(sql`
        INSERT INTO data_exports (id, user_id, status, expires_at, include_campus, include_messaging)
        VALUES (${id}, ${userId}, 'pending', ${expires}, ${this.campusEnabled}, ${this.messagingEnabled}) RETURNING ${fields}
      `);
      if (!row) throw new Error('Thiếu yêu cầu xuất vừa tạo.');
      await enqueue(tx, {
        subject: identityExportRequested,
        envelope: {
          event_id: id,
          entity_id: id,
          version: 1,
          payload: {
            userId,
            deadline: expires.toISOString(),
            ...(this.campusEnabled && { campus: true }),
            ...(this.messagingEnabled && { messaging: true }),
          },
        },
        trace: {},
      });
      return serialize(row);
    });
  }

  async download(
    actor: SessionActor,
    id: string,
  ): Promise<{ url: string } | P1ProblemCode> {
    return this.db.transaction(async (tx) => {
      const session = await this.actor(tx, actor);
      if (!session) return 'p1.invalid_session';
      const [owned] = await tx.execute<{ remaining: number }>(sql`
        SELECT floor(extract(epoch FROM (expires_at - clock_timestamp())))::int AS remaining
        FROM data_exports WHERE id = ${id} AND user_id = ${actor.userId}
          AND status = 'ready' AND expires_at > clock_timestamp()
      `);
      if (!owned || owned.remaining < 1) return 'p1.not_found';
      const policy = this.policy();
      if (!fresh(new Date(session.createdMs), new Date(), policy.reauthMinutes))
        return 'p1.reauth_required';
      const url = await this.store.presignGet(
        exportObjectKey(id, 'archive'),
        Math.min(owned.remaining, policy.signedUrlSeconds),
        'data.zip',
      );
      return { url };
    });
  }

  async completion(event: EventEnvelope, subject: string) {
    const service = exportParticipants.find(
      (name) => subject === `evt.${exportCompletedSubject(name)}`,
    );
    if (!service) throw new Error('Chủ đề báo hoàn tất xuất không hợp lệ.');
    const { entity_id: id } = exportCompleted.parse(event);
    const [row] = await this.db.execute<{ status: string }>(sql`
      UPDATE data_exports SET completed = array_append(completed, ${service})
      WHERE id = ${id} AND status = 'pending' AND expires_at > now() AND NOT (${service} = ANY(completed))
        AND (${service} <> 'campus' OR include_campus)
        AND (${service} <> 'messaging' OR include_messaging)
      RETURNING status
    `);
    if (row) return;
    const [current] = await this.db.execute(sql`
      SELECT id FROM data_exports WHERE id = ${id} AND status IN ('pending', 'ready') AND expires_at > now()
    `);
    if (!current)
      await this.store.deleteObject(exportObjectKey(id, service), this.signal);
  }

  private async *identityPart(tx: DbSession, userId: string) {
    const rows = await tx.execute(sql`
      SELECT id, email, display_name AS "displayName", appearance_preferences AS "appearancePreferences", registration_academic AS "registrationAcademic", email_verified_at AS "emailVerifiedAt",
        created_at AS "createdAt"
      FROM users WHERE id = ${userId}
    `);
    yield encoder.encode(JSON.stringify(rows[0]));
  }

  async maintain(batch: number, failed: () => void = () => {}) {
    for (let count = 0; count < batch && !this.signal?.aborted; count++) {
      let attempted: string | undefined;
      const processed = await this.db
        .transaction(async (tx) => {
          const [due] = await tx.execute<{ id: string }>(sql`
          SELECT e.id FROM data_exports e JOIN users u ON u.id = e.user_id
          WHERE (e.retry_at IS NULL OR e.retry_at <= now()) AND (
            e.status = 'cancelled' OR e.expires_at <= now() OR u.status <> 'active'
            OR (e.status = 'pending' AND cardinality(e.completed) = ${
              exportParticipants.filter(
                (service) => service !== 'campus' && service !== 'messaging',
              ).length
            } + e.include_campus::int + e.include_messaging::int)
            OR (e.status = 'ready' AND e.notified_at IS NULL)
          )
          ORDER BY e.expires_at, e.id LIMIT 1
        `);
          if (!due) return false;
          // Chỉ một worker thao tác kho cho mỗi bản xuất. Xoá tài khoản vẫn đổi
          // trạng thái ngay trong lúc worker đang đọc hoặc ghi object.
          const [lock] = await tx.execute<{ acquired: boolean }>(sql`
          SELECT pg_try_advisory_xact_lock(hashtextextended(${due.id}, 1411)) AS acquired
        `);
          if (!lock?.acquired) return false;
          const [candidate] = await tx.execute<{
            id: string;
            userId: string;
            cleanup: boolean;
            status: string;
            notified: boolean;
            include_campus: boolean;
            include_messaging: boolean;
          }>(sql`
          SELECT e.id, u.id AS "userId", e.status, e.include_campus, e.include_messaging,
            (e.status = 'cancelled' OR e.expires_at <= now() OR u.status <> 'active') AS cleanup,
            e.notified_at IS NOT NULL AS notified
          FROM data_exports e JOIN users u ON u.id = e.user_id
          WHERE e.id = ${due.id} AND (e.retry_at IS NULL OR e.retry_at <= now())
        `);
          if (!candidate) return false;
          const { id, userId } = candidate;
          attempted = id;
          const timeout = AbortSignal.timeout(
            this.policy().operationSeconds * 1000,
          );
          const signal = this.signal
            ? AbortSignal.any([timeout, this.signal])
            : timeout;
          if (candidate.cleanup) {
            const prefix = `exports/${id}/`;
            await this.store.putObject(
              prefix + 'cancelled',
              '',
              { contentType: 'text/plain' },
              signal,
            );
            for (const name of [...exportParticipants, 'archive'] as const)
              await this.store.deleteObject(exportObjectKey(id, name), signal);
            await tx.execute(sql`DELETE FROM data_exports WHERE id = ${id}`);
          } else if (candidate.status === 'pending') {
            const parts = zipParts(
              [
                'identity',
                ...exportParticipants.filter(
                  (service) =>
                    (service !== 'campus' || candidate.include_campus) &&
                    (service !== 'messaging' || candidate.include_messaging),
                ),
              ],
              (name) =>
                name === 'identity'
                  ? this.identityPart(tx, userId)
                  : this.store.readStream(`exports/${id}/${name}.json`, signal),
            );
            await this.store.putStream(
              exportObjectKey(id, 'archive'),
              parts,
              'application/zip',
              signal,
            );
            const expiresAt = new Date(
              Date.now() + this.policy().retentionDays * day,
            );
            await tx.execute(sql`
            UPDATE data_exports SET status = 'ready', expires_at = ${expiresAt}, retry_at = NULL
            WHERE id = ${id} AND status = 'pending' AND expires_at > clock_timestamp()
          `);
          } else if (!candidate.notified) {
            const [recipient] = await tx.execute<{ email: string }>(sql`
            SELECT email FROM users WHERE id = ${userId} AND status = 'active' FOR UPDATE
          `);
            const [ready] = await tx.execute(sql`
            SELECT id FROM data_exports WHERE id = ${id} AND status = 'ready' AND expires_at > now()
          `);
            if (recipient && ready) {
              await this.mail.send({
                kind: 'export_ready',
                email: recipient.email,
                deliveryId: id,
              });
              await tx.execute(
                sql`UPDATE data_exports SET notified_at = now() WHERE id = ${id}`,
              );
            }
          }
          return true;
        })
        .catch(async (error: unknown) => {
          if (!attempted) throw error;
          if (this.signal?.aborted) return false;
          failed();
          await this.db.execute(sql`
          UPDATE data_exports SET retry_at = now() + ${this.policy().retrySeconds} * interval '1 second'
          WHERE id = ${attempted}
        `);
          return true;
        });
      if (!processed) break;
    }
    await this.db.execute(sql`
      DELETE FROM data_export_limits WHERE user_id IN (
        SELECT user_id FROM data_export_limits WHERE next_request_at <= now()
        ORDER BY next_request_at LIMIT ${batch}
      ) AND next_request_at <= now()
    `);
  }
}
