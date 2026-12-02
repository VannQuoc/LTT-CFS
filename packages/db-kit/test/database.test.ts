import { PgDialect, pgTable, timestamp } from 'drizzle-orm/pg-core';
import { expect, test, vi } from 'vitest';
import { connectDatabase, isUnexpired, runMigrations } from '../src/index.js';
import type { PgSession } from 'drizzle-orm/pg-core';

test('chuyển cấu hình kết nối vào adapter đã chọn', () => {
  const connect = vi.fn(() => ({ close: vi.fn() }));
  const options = {
    connectionString: 'postgresql://localhost/example',
    maxConnections: 3,
  };
  expect(connectDatabase(options, connect)).toBe(
    connect.mock.results[0]?.value,
  );
  expect(connect).toHaveBeenCalledOnce();
  expect(connect).toHaveBeenCalledWith(options);
});

test('không gọi adapter hoặc in giá trị nếu ngân sách pool không hợp lệ', () => {
  const connect = vi.fn();
  expect(() =>
    connectDatabase(
      { connectionString: 'secret-marker', maxConnections: 0 },
      connect,
    ),
  ).toThrow(/^Cấu hình kết nối PostgreSQL không hợp lệ\.$/);
  expect(connect).not.toHaveBeenCalled();
});

test('migration thiếu journal báo lỗi trước khi đụng database', async () => {
  const session = {} as PgSession;
  await expect(
    runMigrations(session, { migrationsFolder: 'test/fixture-missing' }),
  ).rejects.toThrow('journal');
});

test('lọc hạn với giờ PostgreSQL và giữ bản ghi không có hạn', () => {
  const posts = pgTable('posts', { expiresAt: timestamp('expires_at') });
  expect(new PgDialect().sqlToQuery(isUnexpired(posts.expiresAt))).toEqual({
    sql: '("posts"."expires_at" IS NULL OR "posts"."expires_at" > now())',
    params: [],
  });
});
