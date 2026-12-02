import { expect, test } from 'vitest';
import { deferred } from '../src/index.js';

test('cho phép hoàn tất tác vụ theo thứ tự xác định', async () => {
  const pending = deferred<string>();
  pending.resolve('đã tải');
  await expect(pending.promise).resolves.toBe('đã tải');
});

test('truyền lỗi tới bên đang chờ', async () => {
  const pending = deferred<never>();
  pending.reject(new Error('lỗi giả'));
  await expect(pending.promise).rejects.toThrow('lỗi giả');
});
