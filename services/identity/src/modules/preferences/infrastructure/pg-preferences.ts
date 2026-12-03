import type { Appearance } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { SessionActor } from '../../sessions/domain/session.js';
import { activeActor } from '../../sessions/infrastructure/pg-sessions.js';

export class PgPreferences {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  async read(actor: SessionActor) {
    const [row] = await this.#db.execute<{ appearance: unknown }>(sql`
      SELECT appearance_preferences AS appearance FROM users
      WHERE id = ${actor.userId} AND ${activeActor(actor)}
    `);
    return row;
  }

  save(actor: SessionActor, appearance: Appearance) {
    return this.#db.transaction(async (tx) => {
      // Giữ cùng thứ tự khoá với luồng thu hồi và kiểm lại phiên sau khi lấy khoá.
      const [user] = await tx.execute(sql`
        SELECT id FROM users WHERE id = ${actor.userId} FOR UPDATE
      `);
      if (!user) return;
      const [row] = await tx.execute<{ appearance: unknown }>(sql`
        UPDATE users SET appearance_preferences = ${JSON.stringify(appearance)}::jsonb
        WHERE id = ${actor.userId} AND ${activeActor(actor)}
        RETURNING appearance_preferences AS appearance
      `);
      return row;
    });
  }
}
