import { openPostgres } from '@ltt/db-kit';
import { adminUserParams } from '@ltt/contracts';
import { env } from './env.js';
import { PgDirectory } from './modules/admin/infrastructure/pg-directory.js';

async function main() {
  const [command, id, ...rest] = process.argv.slice(2);
  const user = adminUserParams.safeParse({ id });
  if (
    !user.success ||
    rest.length ||
    (command !== 'grant' && command !== 'revoke')
  )
    throw new Error('Dùng: grant-platform-admin grant|revoke UUID');
  const options = env.read();
  const db = openPostgres({
    connectionString: options.DATABASE_URL,
    maxConnections: 1,
    maxWaiting: options.DB_POOL_MAX_WAITING,
    timeoutMs: options.DB_POOL_TIMEOUT_MS,
    idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
  });
  try {
    const result = await new PgDirectory(db).setSystemAdmin(
      user.data.id,
      command === 'grant',
    );
    if (result === 'missing') {
      console.error('Không tìm thấy tài khoản.');
      return 1;
    }
    if (result === 'inactive') {
      console.error('Tài khoản phải đang hoạt động mới được cấp quyền.');
      return 1;
    }
    console.log(
      result === 'changed'
        ? 'Đã cập nhật quyền và thu hồi phiên.'
        : 'Quyền đã ở trạng thái yêu cầu.',
    );
    return 0;
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch {
    console.error('Không cập nhật được quyền quản trị.');
    process.exitCode = 1;
  }
}
