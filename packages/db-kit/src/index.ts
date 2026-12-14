import { sql } from 'drizzle-orm';
import type { SQL, SQLWrapper } from 'drizzle-orm';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { MigrationConfig } from 'drizzle-orm/migrator';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { PgSession } from 'drizzle-orm/pg-core';

export * from './session.js';
export * from './outbox.js';
export { openPostgres } from './postgres.js';

export type DatabaseOptions = {
  connectionString: string;
  maxConnections: number;
};

export function connectDatabase<T>(
  options: DatabaseOptions,
  connect: (options: DatabaseOptions) => T,
): T {
  if (
    !options.connectionString ||
    !Number.isSafeInteger(options.maxConnections) ||
    options.maxConnections < 1
  ) {
    throw new Error('Cấu hình kết nối PostgreSQL không hợp lệ.');
  }
  return connect(options);
}

// The caller owns a dedicated connection and serializes migration/deploy through the deployment lock.
export async function runMigrations(
  session: PgSession,
  config: MigrationConfig,
) {
  const migrations = readMigrationFiles(config);
  await new PgDialect().migrate(migrations, session, config);
}

export function isUnexpired(expiresAt: SQLWrapper) {
  return sql`(${expiresAt} IS NULL OR ${expiresAt} > now())`;
}

export function textSearch(value: SQL, query: string) {
  const document = sql`public.search_fold(${value})`;
  const term = sql`public.search_fold(${query})`;
  const vector = sql`to_tsvector('simple', ${document})`;
  const terms = sql`plainto_tsquery('simple', ${term})`;
  return {
    matches: sql`(${vector} @@ ${terms} OR ${term} OPERATOR(public.<%) ${document})`,
    rank: sql`(${document} = ${term}) DESC, (strpos(${document}, ${term}) > 0) DESC,
      ts_rank(${vector}, ${terms}) DESC, public.word_similarity(${term}, ${document}) DESC`,
  };
}
