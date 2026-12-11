import { randomUUID } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type {
  CredentialStore,
  VerifiedCredential,
} from '../application/ports.js';
import { redeemSignupInvite } from './pg-signup-invites.js';

class InvalidSignupInvite extends Error {}
class SignupEmailTaken extends Error {}

export class PgCredentials implements CredentialStore {
  readonly #database: ServiceDatabase;

  constructor(database: ServiceDatabase) {
    this.#database = database;
  }

  async create(
    email: string,
    passwordHash: string,
    displayName = 'Thành viên',
  ) {
    return this.insert(this.#database, email, passwordHash, displayName);
  }

  async createWithInvite(
    email: string,
    passwordHash: string,
    displayName: string | undefined,
    code: string,
  ) {
    try {
      return await this.#database.transaction(async (tx) => {
        if (!(await redeemSignupInvite(tx, code)))
          throw new InvalidSignupInvite();
        const id = await this.insert(tx, email, passwordHash, displayName);
        if (!id) throw new SignupEmailTaken();
        return id;
      });
    } catch (error) {
      if (error instanceof InvalidSignupInvite) return null;
      if (error instanceof SignupEmailTaken) return undefined;
      throw error;
    }
  }

  private async insert(
    tx: DbSession,
    email: string,
    passwordHash: string,
    displayName = 'Thành viên',
  ) {
    if (email.endsWith('@erased.invalid')) return;
    const [created] = await tx.execute<{ id: string }>(sql`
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
