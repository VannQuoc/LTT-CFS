// TẠM THỜI: chỉ để tìm lỗi khởi động của sample trong staging (bí mật staging là bản dùng một lần).
// Chạy initialize() của sample mà không qua bootstrap, in tên, mã và đoạn đầu thông báo lỗi.
import { openPostgres } from '@ltt/db-kit';
import { createLogger, createValkeyClient } from '@ltt/service-kit';
import { createSampleService } from './dist/app.module.js';
import { env } from './dist/env.js';

const describe = (error, depth = 0) => {
  if (!error || depth > 3) return;
  console.error(
    `DEBUG ${'  '.repeat(depth)}${error?.name} code=${error?.code} ${String(error?.message).slice(0, 400)}`,
  );
  describe(error?.cause, depth + 1);
};

try {
  const options = env.read();
  const probe = createValkeyClient(options);
  probe.on('error', (error) => describe(error));
  await probe.connect().then(() => console.error('DEBUG valkey ok'), (error) => describe(error));
  probe.disconnect();
  const logger = createLogger('debug');
  const service = createSampleService(
    options,
    openPostgres({
      connectionString: options.DATABASE_URL,
      maxConnections: options.DB_POOL_MAX,
      maxWaiting: options.DB_POOL_MAX_WAITING,
      timeoutMs: options.DB_POOL_TIMEOUT_MS,
      idleTimeoutMs: options.DB_POOL_IDLE_TIMEOUT_MS,
      onConnectionError: () => {},
    }),
    logger,
  );
  await service.initialize();
  console.error('DEBUG initialize ok');
} catch (error) {
  describe(error);
}
process.exit(0);
