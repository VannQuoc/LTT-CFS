import { generateKeyPairSync, randomUUID } from 'node:crypto';
import {
  audienceKeys,
  communityRoutes,
  maxAudienceKeys,
  permissionResult,
} from '@ltt/contracts';
import {
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { buildAudienceKeys } from '../src/modules/audience/domain/keys.js';
import { registerManagerPermissionRoute } from '../src/modules/accounts/http/routes.js';
import { registerAudienceRoutes } from '../src/modules/audience/http/routes.js';
import type { PermissionSnapshotStore } from '../src/modules/permissions/application/permissions.js';
import { registerPermissionRoutes } from '../src/modules/permissions/http/routes.js';

it('kiểm tra quyền token service trên tuyến quyền và khoá người xem', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const token = (caller: string, target = 'community') =>
    createServiceTokenSigner(caller, pem)(target);
  const verifyService = createServiceTokenVerifier(
    'community',
    async () => publicKey,
  );
  const userId = randomUUID();
  const groupId = '019aeabc-0000-7000-8000-000000000001';
  const spaceId = randomUUID();
  const manager = { role: 'editor', displayName: 'Trang CLB' };
  const lookup = vi.fn(async () => manager);
  const loadKeys = vi.fn(async () => [`group:${groupId}:public`]);
  const load = vi.fn<PermissionSnapshotStore['load']>(async () => ({
    group: {
      type: 'club',
      ownerUserId: null,
      everyone: 1n,
      member: { status: 'active', timeoutUntil: null, roles: [] },
    },
    ancestors: [],
  }));
  const logger = createLogger('silent');
  const log = vi.spyOn(logger, 'log');
  const app = await createServiceApp(
    {
      routes(server) {
        registerAudienceRoutes(
          server,
          { loadKeys, loadDetails: vi.fn() },
          verifyService,
        );
        registerManagerPermissionRoute(server, verifyService, lookup);
        registerPermissionRoutes(server, { load }, verifyService);
      },
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    logger,
  );

  try {
    const audienceUrl = `${communityRoutes.audienceKeys.path}?userId=${userId}`;
    const permissionUrl = `${communityRoutes.permissionCheck.path}?userId=${userId}&groupId=${groupId}&spaceId=${spaceId}`;
    const managerUrl = `${communityRoutes.managerPermission.path}?userId=${userId}&accountId=${groupId}`;
    for (const url of [audienceUrl, permissionUrl, managerUrl]) {
      for (const headers of [
        {},
        { authorization: 'Bearer actor' },
        { 'x-service-token': 'invalid' },
        { 'x-service-token': token('gateway', 'identity') },
        { 'x-service-token': token('identity') },
      ]) {
        const reply = await app.server.inject({ url, headers });
        expect(reply.statusCode).toBe(401);
        expect(reply.json()).toMatchObject({ code: 'p1.invalid_session' });
      }
      expect(load).not.toHaveBeenCalled();
      expect(loadKeys).not.toHaveBeenCalled();
      expect(lookup).not.toHaveBeenCalled();
    }

    for (const caller of ['content', 'gateway']) {
      const headers = { 'x-service-token': token(caller) };
      const allowed = await app.server.inject({ url: managerUrl, headers });
      expect(allowed.statusCode).toBe(200);
      expect(allowed.json()).toEqual({ manager });
      expect(lookup).toHaveBeenLastCalledWith(userId, groupId);
      const audience = await app.server.inject({ url: audienceUrl, headers });
      expect(audience.statusCode).toBe(200);
      expect(audienceKeys.parse(audience.json())).toEqual({
        keys: [`group:${groupId}:public`, 'public'],
      });
      expect(audience.headers['cache-control']).toBe('no-store');
      const permission = await app.server.inject({
        url: permissionUrl,
        headers,
      });
      expect(permission.statusCode).toBe(200);
      expect(permissionResult.parse(permission.json())).toEqual({
        permissions: '1',
        member: true,
      });
      expect(load).toHaveBeenLastCalledWith(userId, groupId, spaceId);
      expect(loadKeys).toHaveBeenLastCalledWith(userId);
    }

    const settings = { 'x-service-token': token('settings') };
    expect(
      (await app.server.inject({ url: audienceUrl, headers: settings }))
        .statusCode,
    ).toBe(401);
    const scoped = await app.server.inject({
      url: permissionUrl + '&includeScope=true',
      headers: settings,
    });
    expect(scoped.statusCode).toBe(200);
    expect(permissionResult.parse(scoped.json())).toEqual({
      permissions: '1',
      member: true,
      scope: { type: 'club', schoolId: null },
    });

    const headers = { 'x-service-token': token('content') };
    const invalid = await app.server.inject({
      url: audienceUrl + '&extra=1',
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    expect(loadKeys).toHaveBeenCalledTimes(2);
    load.mockResolvedValueOnce(undefined);
    const missing = await app.server.inject({ url: permissionUrl, headers });
    expect(missing.statusCode).toBe(404);
    loadKeys.mockResolvedValueOnce(
      Array.from(
        { length: maxAudienceKeys },
        () => `followers:${randomUUID()}`,
      ),
    );
    const overflow = await app.server.inject({ url: audienceUrl, headers });
    expect(overflow.statusCode).toBe(503);
    expect(overflow.json()).toMatchObject({ code: 'p1.unavailable' });
    expect(log.mock.calls).toEqual([
      [
        'error',
        'service.requestFailed',
        { request_id: expect.any(String), trace_id: expect.any(String) },
      ],
    ]);
  } finally {
    await app.close();
  }
});

it('sắp xếp khoá người xem, bỏ trùng và luôn có public', () => {
  const schoolKey = `school:${randomUUID()}`;
  const groupKey = `group:${randomUUID()}:members`;
  expect(buildAudienceKeys([schoolKey, 'public', groupKey, schoolKey])).toEqual(
    [groupKey, 'public', schoolKey],
  );
  expect(buildAudienceKeys([])).toEqual(['public']);
});
