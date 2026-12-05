import { PgDialect } from 'drizzle-orm/pg-core';
import { expect, it, vi } from 'vitest';
import { runOutbox } from '../src/outbox.js';
import type { DbSession, ServiceDatabase } from '../src/session.js';

it('lùi lịch sự kiện gửi lỗi, phát dòng kế tiếp và xác nhận khi thử lại thành công', async () => {
  const first = {
    event_id: 'first',
    subject: 'first',
    envelope: {},
    trace: {},
  };
  const second = { ...first, subject: 'second', event_id: 'second' };
  const controller = new AbortController();
  const execute = vi
    .fn<DbSession['execute']>()
    .mockResolvedValueOnce([first, second])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([first])
    .mockImplementationOnce(async () => {
      controller.abort();
      return [];
    });
  const session: DbSession = { execute: execute as DbSession['execute'] };
  const database: ServiceDatabase = {
    ...session,
    transaction: (run) => run(session),
    listen: async () => async () => {},
    close: async () => {},
  };
  const send = vi
    .fn<(subject: string, transaction: DbSession) => Promise<void>>()
    .mockRejectedValueOnce(new Error('Tạm thời gửi thất bại.'));
  const afterPublish = vi.fn();
  const failed = vi.fn();
  await runOutbox(database, {
    signal: controller.signal,
    batchSize: 2,
    pollMs: 1,
    decode: (subject) => subject,
    send,
    afterPublish,
    failed,
  });
  expect(send.mock.calls).toEqual([
    ['first', session],
    ['second', session],
    ['first', session],
  ]);
  expect(failed).toHaveBeenCalledOnce();
  expect(afterPublish.mock.calls.map(([, event]) => event)).toEqual([
    'second',
    'first',
  ]);
  const dialect = new PgDialect();
  const [read, retry, published, readAgain, publishedRetry] =
    execute.mock.calls.map(([statement]) => dialect.sqlToQuery(statement));
  expect(read?.sql).toContain('retry_after <= now()');
  expect(retry?.sql).toContain('SET retry_after =');
  expect(retry?.params).toEqual([1, 'first']);
  expect(published?.sql).toContain('SET published_at =');
  expect(published?.params).toEqual(['second']);
  expect(readAgain).toEqual(read);
  expect(publishedRetry?.params).toEqual(['first']);
});
