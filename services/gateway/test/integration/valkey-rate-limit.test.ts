import { createValkeyClient } from '@ltt/service-kit';
import { portOf, startValkey } from '@ltt/testing';
import { expect, it } from 'vitest';
import { takeValkeyQuota } from '../../src/valkey-rate-limit.js';

it('chia hạn mức nguyên tử giữa kết nối Valkey và chỉ tính lượt được chấp nhận', async () => {
  const server = await startValkey();
  const options = {
    VALKEY_URL: `redis://${portOf(server, 6379)}`,
    VALKEY_PASSWORD: undefined,
    STARTUP_TIMEOUT_MS: 2000,
  };
  const first = createValkeyClient(options);
  const second = createValkeyClient(options);
  try {
    await Promise.all([first.connect(), second.connect()]);
    const results = await Promise.all(
      Array.from({ length: 16 }, (_, index) =>
        takeValkeyQuota(
          index % 2 ? first : second,
          [`ip:${index}`, 'user:same'],
          [1, 1],
        ),
      ),
    );
    expect(results.filter((wait) => wait === 0)).toHaveLength(1);
    const denied = results.findIndex((wait) => wait > 0);
    expect(denied).toBeGreaterThanOrEqual(0);
    expect(
      await takeValkeyQuota(second, [`ip:${denied}`, 'user:other'], [1, 1]),
    ).toBe(0);
    expect(await takeValkeyQuota(first, [`ip:${denied}`], [1])).toBeGreaterThan(
      0,
    );
    const keys = await first.keys('gateway:ratelimit:*');
    expect(keys).toHaveLength(4);
    for (const key of keys) expect(await first.pttl(key)).toBeGreaterThan(0);
    await expect
      .poll(() => first.keys('gateway:ratelimit:*'), { timeout: 3000 })
      .toEqual([]);
  } finally {
    first.disconnect();
    second.disconnect();
    await server.stop();
  }
}, 120_000);
