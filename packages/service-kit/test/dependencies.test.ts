import { describe, expect, it } from 'vitest';
import { createValkeyClient } from '../src/dependencies.js';

describe('createValkeyClient', () => {
  it('dùng mật khẩu từ file bí mật khi URL chỉ có username', () => {
    const redis = createValkeyClient({
      VALKEY_URL: 'redis://sample@valkey:6379',
      VALKEY_PASSWORD: 'p@ss:w/rd',
      STARTUP_TIMEOUT_MS: 1000,
    });
    expect(redis.options.username).toBe('sample');
    expect(redis.options.password).toBe('p@ss:w/rd');
    expect(redis.options.host).toBe('valkey');
    redis.disconnect();
  });

  it('giữ URL nguyên vẹn khi không có mật khẩu', () => {
    const redis = createValkeyClient({
      VALKEY_URL: 'redis://valkey:6379',
      VALKEY_PASSWORD: undefined,
      STARTUP_TIMEOUT_MS: 1000,
    });
    expect(redis.options.password).toBeFalsy();
    redis.disconnect();
  });
});
