import type { InternalRoute } from '@ltt/contracts';
import { expect, it, vi } from 'vitest';
import { SessionDevices } from '../src/modules/sessions/application/session-devices.js';
import { SessionRevocations } from '../src/modules/sessions/application/session-revocations.js';
import { createSessionDeviceHandlers } from '../src/modules/sessions/http/session-devices.js';
import { createSessionRevocationHandlers } from '../src/modules/sessions/http/session-revocations.js';

const sessionId = '124ea64a-d52a-4eb3-991a-f87eeeb9ea1e';
const userId = 'fee14302-f555-44e3-8788-9a1154fca295';
const access = { sessionId, userId };
const request = (path: string) =>
  new Request(`https://identity.test/internal/v1/auth/${path}`);
const verifyService = async (credential: string, _route: InternalRoute) =>
  credential;

it('tuyến thiết bị đòi caller gateway và dùng danh tính từ access token', async () => {
  const listDevices = vi.fn(async () => []);
  const revokeDevice = vi.fn(async () => 'session_not_found' as const);
  const verifyAccess = vi.fn(async (token: string) =>
    token === 'valid' ? access : undefined,
  );
  const handlers = createSessionDeviceHandlers({
    verifyService,
    verifyAccess,
    devices: new SessionDevices({ listDevices, revokeDevice }),
    pageSize: () => 5,
  });

  expect(
    (await handlers.list(request('sessions'), 'realtime', 'valid')).status,
  ).toBe(401);
  expect(verifyAccess).not.toHaveBeenCalled();
  expect((await handlers.revoke(sessionId, 'gateway', 'invalid')).status).toBe(
    401,
  );
  expect(revokeDevice).not.toHaveBeenCalled();
  expect(
    (await handlers.list(request('sessions?cursor=wrong'), 'gateway', 'valid'))
      .status,
  ).toBe(400);
  expect(
    (await handlers.list(request('sessions'), 'gateway', 'valid')).status,
  ).toBe(200);
  expect(listDevices).toHaveBeenCalledExactlyOnceWith(access, undefined, 6);
  expect((await handlers.revoke(sessionId, 'gateway', 'valid')).status).toBe(
    404,
  );
  expect(revokeDevice).toHaveBeenCalledExactlyOnceWith(access, sessionId);
});

it('snapshot và tra cứu chỉ mở cho gateway và realtime, bỏ qua truy vấn khi sai caller', async () => {
  const listRevocations = vi.fn(async () => []);
  const isRevoked = vi.fn(async () => true);
  const handlers = createSessionRevocationHandlers({
    verifyService,
    revocations: new SessionRevocations({ listRevocations, isRevoked }),
    pageSize: () => 5,
  });
  expect((await handlers.list(request('revocations'), 'sample')).status).toBe(
    401,
  );
  expect((await handlers.lookup(sessionId, 'settings')).status).toBe(401);
  expect(listRevocations).not.toHaveBeenCalled();
  expect(isRevoked).not.toHaveBeenCalled();
  const cursor = `2026-12-03T00:00:00.123456Z|${sessionId}`;
  expect(
    (
      await handlers.list(
        request(`revocations?cursor=${encodeURIComponent(cursor)}`),
        'realtime',
      )
    ).status,
  ).toBe(200);
  expect(listRevocations).toHaveBeenCalledExactlyOnceWith(
    {
      sessionId,
      revokedAt: '2026-12-03T00:00:00.123456Z',
    },
    6,
  );
  expect(await (await handlers.lookup(sessionId, 'gateway')).json()).toEqual({
    revoked: true,
  });
});
