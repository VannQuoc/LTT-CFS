import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';

const directory = new URL('./migrations/', import.meta.url);
const sourceSchema = process.env.LTT_MIGRATION_SOURCE;
const targetSchema = process.env.LTT_MIGRATION_TARGET;
const schemaDigest = (rows) =>
  createHash('sha256')
    .update(rows.map(({ name, checksum }) => name + ':' + checksum).join('\n'))
    .digest('hex');
let database;

try {
  database = openPostgres({
    connectionString: (
      await readFile('/run/secrets/database_url', 'utf8')
    ).trim(),
    maxConnections: 1,
    maxWaiting: 1,
    timeoutMs: 10_000,
    idleTimeoutMs: 1_000,
  });
  const role = await database.execute(sql`SELECT current_user AS name`);
  const service =
    /^(sample|settings|identity|content|community|moderation|notification|media|campus|messaging)_migrate$/.exec(
      role[0]?.name,
    )?.[1];
  if (!service) throw new Error('Migration role required');

  const files = (await readdir(directory))
    .filter((name) => /^\d{4}_[a-z_]+\.sql$/.test(name))
    .sort();
  if (files.length === 0) throw new Error('Missing migrations');

  await database.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(780051)`);
    await tx.execute(sql`CREATE SCHEMA IF NOT EXISTS ltt_migrations`);
    await tx.execute(sql`CREATE TABLE IF NOT EXISTS ltt_migrations.applied (
      name text PRIMARY KEY, checksum text NOT NULL
    )`);
    const applied = await tx.execute(
      sql`SELECT name, checksum FROM ltt_migrations.applied ORDER BY name`,
    );
    if (sourceSchema && schemaDigest(applied) !== sourceSchema)
      throw new Error('Source schema changed');
    const runtime = sql.identifier(service + '_app');
    for (const [index, name] of files.entries()) {
      const script = await readFile(new URL(name, directory), 'utf8');
      const checksum = createHash('sha256').update(script).digest('hex');
      if (index < applied.length) {
        if (
          applied[index].name !== name ||
          applied[index].checksum !== checksum
        )
          throw new Error('Migration history diverged');
        continue;
      }
      await tx.execute(sql.raw(script));
      await tx.execute(
        sql`INSERT INTO ltt_migrations.applied VALUES (${name}, ${checksum})`,
      );
    }
    if (applied.length > files.length)
      throw new Error('Database schema is ahead of image');
    const migrated = await tx.execute(
      sql`SELECT name, checksum FROM ltt_migrations.applied ORDER BY name`,
    );
    if (targetSchema && schemaDigest(migrated) !== targetSchema)
      throw new Error('Target schema differs from manifest');
    await tx.execute(
      sql`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${runtime}`,
    );
    await tx.execute(
      sql`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${runtime}`,
    );
  });

  console.log('Schema ready: ' + files.at(-1));
} catch {
  console.error(
    'Migration failed. Check database access, migration history and image version.',
  );
  process.exitCode = 1;
} finally {
  await database?.close();
}
