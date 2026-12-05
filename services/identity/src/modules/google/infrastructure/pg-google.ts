import { randomUUID } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { VerifiedCredential } from '../../credentials/application/ports.js';
import type { SessionActor } from '../../sessions/domain/session.js';
import type {
  GoogleClaims,
  GoogleFlow,
  GoogleStore,
} from '../application/google.js';

async function active(db: DbSession, { userId, sessionId }: SessionActor) {
  const rows = await db.execute(sql`
    SELECT 1 FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.id = ${sessionId} AND user_id = ${userId} AND users.status = 'active'
      AND revoked_at IS NULL AND expires_at > clock_timestamp()
  `);
  return rows.length === 1;
}

export class PgGoogle implements GoogleStore {
  readonly #db: ServiceDatabase;

  constructor(db: ServiceDatabase) {
    this.#db = db;
  }

  async save(
    flow: GoogleFlow & {
      stateHash: Buffer;
      browserHash: Buffer;
      linkSession: string | null;
    },
    ttlSeconds: number,
  ) {
    await this.#db.execute(sql`
      INSERT INTO google_flows (state_hash, browser_hash, nonce, verifier, link_session_id, expires_at)
      VALUES (${flow.stateHash}, ${flow.browserHash}, ${flow.nonce}, ${flow.verifier}, ${flow.linkSession},
        clock_timestamp() + make_interval(secs => ${ttlSeconds}::double precision))
    `);
  }

  async take(
    stateHash: Buffer,
    browserHash: Buffer,
    linkSession: string | null,
  ) {
    const [flow] = await this.#db.execute<GoogleFlow>(sql`
      DELETE FROM google_flows WHERE state_hash = ${stateHash} AND browser_hash = ${browserHash}
        AND link_session_id IS NOT DISTINCT FROM ${linkSession}::uuid
        AND expires_at > clock_timestamp() RETURNING nonce, verifier
    `);
    return flow;
  }

  async pruneExpired(limit: number) {
    await this.#db.execute(sql`
      WITH expired AS (
        SELECT state_hash FROM google_flows WHERE expires_at <= statement_timestamp()
        ORDER BY expires_at LIMIT ${limit} FOR UPDATE SKIP LOCKED
      )
      DELETE FROM google_flows USING expired WHERE google_flows.state_hash = expired.state_hash
    `);
  }

  active(actor: SessionActor) {
    return active(this.#db, actor);
  }

  async find(subject: string, email: string) {
    const [account] = await this.#db.execute<{
      userId: string;
      linked: boolean;
    }>(sql`
      SELECT user_id AS "userId", true AS linked FROM oauth_identities
      WHERE provider = 'google' AND subject = ${subject}
      UNION ALL
      SELECT id AS "userId", false AS linked FROM users WHERE email = ${email}
      ORDER BY linked DESC LIMIT 1
    `);
    return account;
  }

  async linked(subject: string, userId: string) {
    const [account] = await this.#db.execute<VerifiedCredential>(sql`
      SELECT users.id AS "userId", credential_version AS "credentialVersion"
      FROM oauth_identities JOIN users ON users.id = user_id
      WHERE provider = 'google' AND subject = ${subject}
        AND users.id = ${userId} AND users.status IN ('active', 'pending_erasure')
    `);
    return account;
  }

  create({ subject, email }: GoogleClaims) {
    return this.#db.transaction(async (tx) => {
      if (email.endsWith('@erased.invalid')) return 'ownership_required';
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${'google:' + subject}, 0))`,
      );
      const existing = await tx.execute(
        sql`SELECT 1 FROM oauth_identities WHERE provider = 'google' AND subject = ${subject}`,
      );
      if (existing.length) return 'provider_conflict';
      const [account] = await tx.execute<VerifiedCredential>(sql`
        INSERT INTO users (id, email, email_verified_at) VALUES (${randomUUID()}, ${email}, clock_timestamp())
        ON CONFLICT (email) DO NOTHING RETURNING id AS "userId", credential_version AS "credentialVersion"
      `);
      if (!account) return 'ownership_required';
      await tx.execute(
        sql`INSERT INTO oauth_identities (provider, subject, user_id) VALUES ('google', ${subject}, ${account.userId})`,
      );
      return account;
    });
  }

  link(actor: SessionActor, subject: string) {
    return this.#db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${'google:' + subject}, 0))`,
      );
      await tx.execute(
        sql`SELECT 1 FROM users WHERE id = ${actor.userId} FOR UPDATE`,
      );
      if (!(await active(tx, actor))) return false;
      await tx.execute(sql`
        INSERT INTO oauth_identities (provider, subject, user_id)
        VALUES ('google', ${subject}, ${actor.userId}) ON CONFLICT DO NOTHING
      `);
      const rows = await tx.execute(sql`
        SELECT 1 FROM oauth_identities WHERE provider = 'google' AND subject = ${subject} AND user_id = ${actor.userId}
      `);
      return rows.length === 1;
    });
  }
}
