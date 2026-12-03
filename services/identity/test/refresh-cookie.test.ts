import { expect, it, vi } from 'vitest';
import { createRefreshHandler } from '../src/modules/sessions/http/refresh-cookie.js';
import { createRefreshCipher } from '../src/modules/sessions/infrastructure/refresh-cipher.js';

const origin = 'https://example.test';
const path = '/api/v1/auth/refresh';
const current = 'A'.repeat(43);
const next = 'B'.repeat(42) + 'A';
const refreshExpiresAt = new Date('2027-01-01T00:00:00Z');

function request(headers: Record<string, string>, method = 'POST') {
  return new Request(origin + path, { method, headers });
}

it('đổi cookie sau POST cùng Origin và trả riêng access token', async () => {
  const refresh = vi.fn(async () => ({
    ok: true as const,
    accessToken: 'access-fixture',
    expiresInSeconds: 600,
    refreshToken: next,
    refreshExpiresAt,
  }));
  const handle = createRefreshHandler(origin, refresh);
  const response = await handle(
    request({ origin, cookie: `a=1; __Secure-rt=${current}` }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(response.headers.get('set-cookie')).toBe(
    `__Secure-rt=${next}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Expires=Fri, 01 Jan 2027 00:00:00 GMT`,
  );
  expect(await response.json()).toEqual({
    accessToken: 'access-fixture',
    expiresInSeconds: 600,
  });
  expect(refresh).toHaveBeenCalledExactlyOnceWith(current);
});

it('chặn phương thức khác, Origin thiếu hoặc sai và cookie thiếu, sai hoặc trùng', async () => {
  const refresh = vi.fn(async () => ({
    ok: false as const,
    code: 'invalid_session' as const,
  }));
  const handle = createRefreshHandler(origin, refresh);
  const cookie = `__Secure-rt=${current}`;
  expect((await handle(request({ origin, cookie }, 'GET'))).status).toBe(405);
  const attempts: Record<string, string>[] = [
    { cookie },
    { origin: 'null', cookie },
    { origin: 'https://sub.example.test', cookie },
    { origin },
    { origin, cookie: '__Secure-rt=wrong' },
    { origin, cookie: `${cookie}; __Secure-rt=${next}` },
  ];
  for (const headers of attempts) {
    const response = await handle(request(headers));
    expect(response.status).toBe(401);
    expect(response.headers.has('set-cookie')).toBe(false);
  }
  expect(refresh).not.toHaveBeenCalled();
  const rejected = await handle(request({ origin, cookie }));
  expect(rejected.status).toBe(401);
  expect(rejected.headers.has('set-cookie')).toBe(false);
  expect(await rejected.json()).toMatchObject({
    code: 'identity.invalid_session',
  });
});

it('xác thực bản mã và ràng buộc với mã phiên', () => {
  const cipher = createRefreshCipher(Buffer.alloc(32, 1));
  const sealed = cipher.seal(current, 'session-one');
  expect(cipher.open(sealed, 'session-one') === current).toBe(true);
  expect(() => cipher.open(sealed, 'session-two')).toThrow();
  sealed.writeUInt8(sealed.readUInt8(sealed.length - 1) ^ 1, sealed.length - 1);
  expect(() => cipher.open(sealed, 'session-one')).toThrow();
});
