import { randomUUID } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type {
  CredentialStore,
  VerifiedCredential,
} from '../application/ports.js';

export class PgCredentials implements CredentialStore {
  readonly #database: DbSession;

  constructor(database: DbSession) {
    this.#database = database;
  }

  async create(
    email: string,
    passwordHash: string,
    displayName = 'Thành viên',
  ) {
    if (email.endsWith('@erased.invalid')) return;
    const [created] = await this.#database.execute<{ id: string }>(sql`
      INSERT INTO users (id, email, password_hash, display_name)
      VALUES (${randomUUID()}, ${email}, ${passwordHash}, ${displayName})
      ON CONFLICT (email) DO NOTHING
      RETURNING id
    `);
    return created?.id;
  }

  async find(email: string) {
    const [credential] = await this.#database.execute<
      VerifiedCredential & { passwordHash: string }
    >(sql`
      SELECT id AS "userId", credential_version AS "credentialVersion",
        password_hash AS "passwordHash"
      FROM users
      WHERE email = ${email} AND status IN ('active', 'pending_erasure') AND password_hash IS NOT NULL
    `);
    return credential;
  }
}
