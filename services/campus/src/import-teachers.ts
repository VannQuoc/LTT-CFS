import { readFile } from 'node:fs/promises';
import { campusTeacherImport, settingsRegistry } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { z } from 'zod';
import { env } from './env.js';

async function main(schoolArg: string | undefined, path: string | undefined) {
  const school = z.uuid().parse(schoolArg);
  if (!path) throw new Error('Thiếu đường dẫn JSON.');
  const rows = campusTeacherImport.parse(
    JSON.parse(await readFile(path, 'utf8')),
  );
  const limits = settingsRegistry['campus.api.limits'].default;
  if (
    rows.length > limits.importRows ||
    new Set(rows.map((r) => r.externalKey)).size !== rows.length ||
    rows.some((r) =>
      [r.name, r.subject, r.externalKey].some((v) => v.length > limits.name),
    )
  )
    throw new Error('Danh sách vượt giới hạn hoặc trùng mã ngoài.');
  const options = env.read();
  const db = openPostgres({
    connectionString: options.DATABASE_URL,
    maxConnections: options.DB_POOL_MAX,
    maxWaiting: options.DB_POOL_MAX_WAITING,
    timeoutMs: options.DB_POOL_TIMEOUT_MS,
    idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
  });
  try {
    await db.transaction(async (tx) => {
      for (const row of rows)
        await tx.execute(sql`INSERT INTO teachers (school_id, external_key, name, subject)
        VALUES (${school}, ${row.externalKey}, ${row.name}, ${row.subject})
        ON CONFLICT (school_id, external_key) DO UPDATE SET name = excluded.name, subject = excluded.subject`);
    });
    console.log(`Đã nhập ${rows.length} giáo viên.`);
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  await main(process.argv[2], process.argv[3]).catch(() => {
    console.error('Không nhập được danh sách giáo viên.');
    process.exitCode = 1;
  });
}
