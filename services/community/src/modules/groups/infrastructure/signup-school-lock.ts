import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';

export function lockSignupSchoolUser(tx: DbSession, userId: string) {
  return tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${'community.signup-school:' + userId}, 0))`,
  );
}
