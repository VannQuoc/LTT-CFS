import { expect, it, vi } from 'vitest';
import { createGatewayRateLimit } from '../src/rate-limit.js';

it('giới hạn khách theo IP và theo cửa sổ phút', () => {
  let now = 0;
  const limiter = createGatewayRateLimit({
    rates: () => ({
      ip: 100,
      user: 100,
      localIp: 100,
      localUser: 100,
      localTotal: 100,
      guestPerMin: 2,
    }),
    maxLocalKeys: () => 10,
    distributed: async () => 0,
    clock: () => now,
  });
  expect(limiter.beforeAuth('a', true)).toBe(0);
  expect(limiter.beforeAuth('a', true)).toBe(0);
  expect(limiter.beforeAuth('a', true)).toBe(30_000_000);
  expect(limiter.beforeAuth('b', true)).toBe(0);
  expect(limiter.beforeAuth('a')).toBe(0);
  now = 60_000_000;
  expect(limiter.beforeAuth('a', true)).toBe(0);
});

it('giữ trần người dùng và trần tổng ngay cả khi Valkey chấp nhận', async () => {
  const distributed = vi.fn(async () => 0);
  const limiter = createGatewayRateLimit({
    rates: () => ({
      ip: 10,
      user: 10,
      localIp: 10,
      localUser: 1,
      localTotal: 2,
    }),
    maxLocalKeys: () => 10,
    distributed,
    clock: () => 0,
  });
  expect(limiter.beforeAuth('first')).toBe(0);
  expect(await limiter.afterAuth('first', 'same-user')).toBe(0);
  expect(limiter.beforeAuth('second')).toBe(0);
  expect(await limiter.afterAuth('second', 'same-user')).toBe(1_000_000);
  expect(limiter.beforeAuth('third')).toBe(500_000);
  expect(distributed).toHaveBeenCalledOnce();
});

it('giữ trần bộ nhớ khi gặp IP mới và cho dùng lại chỗ đã hết hạn', () => {
  let now = 0;
  const limiter = createGatewayRateLimit({
    rates: () => ({
      ip: 10,
      user: 10,
      localIp: 1,
      localUser: 1,
      localTotal: 10,
    }),
    maxLocalKeys: () => 1,
    distributed: async () => 0,
    clock: () => now,
  });
  expect(limiter.beforeAuth('first')).toBe(0);
  expect(limiter.beforeAuth('second')).toBe(1_000_000);
  expect(limiter.beforeAuth('first')).toBe(1_000_000);
  now = 1_000_000;
  expect(limiter.beforeAuth('second')).toBe(0);
});
