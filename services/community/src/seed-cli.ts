import { parseArgs } from 'node:util';
import { handle, newSchool } from '@ltt/contracts';
import { openPostgres } from '@ltt/db-kit';
import { env } from './env.js';
import { seedSchool } from './modules/groups/infrastructure/seed-school.js';

const usage =
  'Dùng: seed-cli --school-name TÊN --school-handle HANDLE --confession-handle HANDLE [--owner-user-id UUID]';

export function parseSeedArgs(args: string[]) {
  try {
    const { values } = parseArgs({
      args,
      options: {
        'school-name': { type: 'string' },
        'school-handle': { type: 'string' },
        'confession-handle': { type: 'string' },
        'owner-user-id': { type: 'string' },
      },
    });
    const school = newSchool.parse({
      name: values['school-name'],
      ownerUserId: values['owner-user-id'] ?? null,
    });
    const schoolHandle = handle.parse(values['school-handle']);
    const confessionHandle = handle.parse(values['confession-handle']);
    if (schoolHandle === confessionHandle) throw new Error(usage);
    return { ...school, schoolHandle, confessionHandle };
  } catch {
    throw new Error(usage);
  }
}

async function main() {
  let input: ReturnType<typeof parseSeedArgs>;
  try {
    input = parseSeedArgs(process.argv.slice(2));
  } catch {
    console.error(usage);
    return 1;
  }
  const options = env.read();
  const db = openPostgres({
    connectionString: options.DATABASE_URL,
    maxConnections: 1,
    maxWaiting: options.DB_POOL_MAX_WAITING,
    timeoutMs: options.DB_POOL_TIMEOUT_MS,
    idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
  });
  try {
    const { created, skipped } = await seedSchool(db, input);
    console.log(`Đã tạo: ${created}, đã có: ${skipped}.`);
    return 0;
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch {
    console.error('Không khởi tạo được trường và trang chính thức.');
    process.exitCode = 1;
  }
}
