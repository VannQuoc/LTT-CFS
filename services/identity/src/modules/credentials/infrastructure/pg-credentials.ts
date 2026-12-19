import { randomUUID } from 'node:crypto';
import { academicRegistration } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type {
  CredentialStore,
  RegistrationAcademic,
  VerifiedCredential,
} from '../application/ports.js';
import { redeemSignupInvite } from './pg-signup-invites.js';

class InvalidSignupInvite extends Error {}
class SignupEmailTaken extends Error {}

export class PgCredentials implements CredentialStore {
  readonly #database: ServiceDatabase;
  readonly #grantsSchool: (schoolId: string) => boolean;

  constructor(
    database: ServiceDatabase,
    grantsSchool = (_schoolId: string) => false,
  ) {
    this.#database = database;
    this.#grantsSchool = grantsSchool;
  }

  async create(
    email: string,
    passwordHash: string,
    displayName = 'Thành viên',
    academic?: RegistrationAcademic,
  ) {
    return this.insert(
      this.#database,
      email,
      passwordHash,
      displayName,
      academic,
    );
  }

  async createWithInvite(
    email: string,
    passwordHash: string,
    displayName: string | undefined,
    code: string,
    academic?: RegistrationAcademic,
  ) {
    try {
      return await this.#database.transaction(async (tx) => {
        const invite = await redeemSignupInvite(tx, code);
        if (!invite) throw new InvalidSignupInvite();
        const id = await this.insert(
          tx,
          email,
          passwordHash,
          displayName,
          academic,
        );
        if (!id) throw new SignupEmailTaken();
        if (this.#grantsSchool(invite.schoolId)) {
          await tx.execute(sql`
            INSERT INTO pending_signup_school_grants (user_id, issuer_id, school_id)
            VALUES (${id}, ${invite.issuerId}, ${invite.schoolId})
          `);
        }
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
    academic?: RegistrationAcademic,
  ) {
    if (email.endsWith('@erased.invalid')) return;
    const [created] = await tx.execute<{ id: string }>(sql`
      INSERT INTO users (id, email, password_hash, display_name, registration_academic)
      VALUES (${randomUUID()}, ${email}, ${passwordHash}, ${displayName}, ${academic ? JSON.stringify(academicRegistration.parse(academic)) : null}::jsonb)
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
