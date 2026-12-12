import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { adminUserPage, identityMe } from '@ltt/contracts';
import type { z } from 'zod';
import type { SessionActor } from '../../sessions/domain/session.js';
import { revokeAllSessions } from '../../sessions/infrastructure/pg-sessions.js';

type User = z.infer<typeof adminUserPage>['items'][number];

export class PgDirectory {
  readonly #db: ServiceDatabase;
  private readonly suppressed:
    ((email: string) => Promise<boolean>) | undefined;

  constructor(
    db: ServiceDatabase,
    suppressed?: (email: string) => Promise<boolean>,
  ) {
    this.#db = db;
    this.suppressed = suppressed;
  }

  async me(actor: SessionActor) {
    const [user] = await this.#db.execute<
      z.infer<typeof identityMe> & { email: string }
    >(sql`
      SELECT users.id, display_name AS "displayName", platform_admin AS "systemAdmin", email
      FROM users JOIN sessions ON sessions.user_id = users.id
      WHERE users.id = ${actor.userId} AND users.status IN ('active', 'pending_erasure')
        AND sessions.id = ${actor.sessionId} AND sessions.revoked_at IS NULL
        AND sessions.expires_at > statement_timestamp()
    `);
    if (!user) return;
    const { email, ...profile } = user;
    return (await this.suppressed?.(email))
      ? { ...profile, emailDeliveryIssue: true as const }
      : profile;
  }

  async list(cursor: string | undefined, q: string | undefined, limit: number) {
    const before = cursor ? sql`AND id > ${cursor}` : sql``;
    const matches = q
      ? sql`
      AND (strpos(email, lower(${q})) > 0 OR strpos(lower(display_name), lower(${q})) > 0)
    `
      : sql``;
    const rows = await this.#db.execute<User>(sql`
      SELECT id, display_name AS "displayName", email,
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt",
        platform_admin AS "systemAdmin", status <> 'active' AS disabled
      FROM users WHERE true ${before} ${matches}
      ORDER BY id LIMIT ${limit + 1}
    `);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
      items,
      nextCursor: rows.length > limit && last ? last.id : null,
    };
  }

  async count() {
    const [row] = await this.#db.execute<{ users: number }>(
      sql`SELECT count(*)::float8 AS users FROM users`,
    );
    if (!row) throw new Error('Không đọc được số tài khoản.');
    return row;
  }

  revokeSessions(id: string) {
    return this.#db.transaction(async (tx) => {
      const [user] = await tx.execute(
        sql`SELECT 1 FROM users WHERE id = ${id} FOR UPDATE`,
      );
      if (!user) return false;
      await revokeAllSessions(tx, id);
      return true;
    });
  }

  setSystemAdmin(id: string, granted: boolean) {
    return this.#db.transaction(async (tx) => {
      const [user] = await tx.execute<{ granted: boolean; status: string }>(sql`
        SELECT platform_admin AS granted, status FROM users WHERE id = ${id} FOR UPDATE
      `);
      if (!user) return 'missing';
      if (granted && user.status !== 'active') return 'inactive';
      if (user.granted === granted) return 'unchanged';
      await tx.execute(
        sql`UPDATE users SET platform_admin = ${granted} WHERE id = ${id}`,
      );
      await revokeAllSessions(tx, id);
      return 'changed';
    });
  }
}
