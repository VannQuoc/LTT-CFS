import type { ServiceDatabase } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createCommunityService } from '../src/app.module.js';

it('khởi tạo dịch vụ, kiểm tra DB qua health endpoint và đóng kết nối', async () => {
  const database = {
    execute: vi.fn(async () => []),
    close: vi.fn(async () => {}),
    async transaction() {
      throw new Error('Health endpoint không mở giao dịch.');
    },
    listen: vi.fn<ServiceDatabase['listen']>(),
  } satisfies ServiceDatabase;
  const app = await createServiceApp(
    createCommunityService(database),
    createLogger('silent'),
  );
  try {
    expect(database.execute).toHaveBeenCalledOnce();
    expect((await app.server.inject('/health/live')).statusCode).toBe(200);
    expect((await app.server.inject('/health/ready')).statusCode).toBe(200);
    expect(database.execute).toHaveBeenCalledTimes(2);
    database.execute.mockRejectedValueOnce(new Error('Lỗi kết nối DB.'));
    expect((await app.server.inject('/health/ready')).statusCode).toBe(503);
    expect((await app.server.inject('/groups')).statusCode).toBe(404);
  } finally {
    await app.close();
  }
  expect(database.close).toHaveBeenCalledOnce();
});
