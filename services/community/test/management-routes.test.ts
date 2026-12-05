import { managementRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { Management } from '../src/modules/management/application/management.js';
import { registerManagementRoutes } from '../src/modules/management/http/routes.js';
import { managementPolicy } from '../src/modules/management/infrastructure/policy.js';

const actor = '9a2b18cf-4264-466a-975f-c3af10851635';
const id = '018fa0c2-a275-7aa0-8ea3-4142ddd782c3';

it('xác thực 32 tuyến và chặn dữ liệu sai trước khi gọi kho', async () => {
  const read = vi.fn();
  const transaction = vi.fn();
  const verifyService = vi.fn(async (token: string) =>
    token === 'gateway' ? 'gateway' : undefined,
  );
  const management = new Management(
    { read, transaction },
    { get: () => 5 },
    managementPolicy,
  );
  const logger = createLogger('silent');
  const log = vi.spyOn(logger, 'log');
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerManagementRoutes(server, {
          management,
          verifyService,
          verifyAccess: async (token) =>
            token === 'actor' ? { userId: actor } : undefined,
        }),
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    logger,
  );
  const headers = {
    authorization: 'Bearer actor',
    'x-service-token': 'gateway',
  };
  try {
    const routes = Object.values(managementRoutes);
    expect(routes).toHaveLength(32);
    for (const route of routes) {
      const url = route.path.replaceAll(/:\w+/gu, 'sai');
      const request = { method: route.method, url };
      expect(
        (
          await app.server.inject({
            ...request,
            headers: { authorization: headers.authorization },
          })
        ).json(),
      ).toMatchObject({ code: 'p1.invalid_session' });
      expect(
        (
          await app.server.inject({
            ...request,
            headers: { 'x-service-token': headers['x-service-token'] },
          })
        ).json(),
      ).toMatchObject({ code: 'p1.invalid_session' });
      expect(
        (await app.server.inject({ ...request, headers })).json(),
      ).toMatchObject({ code: 'p1.not_found' });
      expect(verifyService).toHaveBeenLastCalledWith('gateway', route);
      expect(route.permission).toBe(
        route.path.includes('/admin/') ? 'SYSTEM_ADMIN' : 'OWN_SESSION',
      );
    }
    const invalid = [
      {
        route: managementRoutes.createRole,
        payload: { name: 'Role', position: 12 },
      },
      { route: managementRoutes.setTimeout, payload: { minutes: 0 } },
      { route: managementRoutes.reorderRoles, payload: { roleIds: [id, id] } },
      {
        route: managementRoutes.setOverwrite,
        payload: { allow: '1', deny: '1' },
      },
    ];
    for (const { route, payload } of invalid) {
      const url = route.path
        .replace(':targetType', 'member')
        .replaceAll(/:\w+/gu, id);
      const response = await app.server.inject({
        method: route.method,
        url,
        headers,
        payload,
      });
      expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
      expect(response.headers['cache-control']).toBe('no-store');
    }
    expect(read).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
