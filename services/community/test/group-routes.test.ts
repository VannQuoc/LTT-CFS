import { communityRoutes, managementRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { Groups } from '../src/modules/groups/application/groups.js';
import { registerGroupRoutes } from '../src/modules/groups/http/routes.js';
import { TestGroupSettings } from './group-settings.js';

it('xác thực từng tuyến nhóm trước khi đọc hay ghi và kiểm tra đầu vào', async () => {
  const read = vi.fn();
  const transaction = vi.fn();
  const canJoin = vi.fn();
  const verifyService = vi.fn(async (token: string) =>
    token === 'gateway' ? 'gateway' : undefined,
  );
  const logger = createLogger('silent');
  const log = vi.spyOn(logger, 'log');
  const groups = new Groups(
    { read, transaction },
    new TestGroupSettings(),
    canJoin,
  );
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerGroupRoutes(server, {
          groups,
          verifyService,
          verifyAccess: async (token) =>
            token === 'actor'
              ? { userId: '9a2b18cf-4264-466a-975f-c3af10851635' }
              : undefined,
        }),
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
    },
    logger,
  );
  try {
    const routes = Object.values(communityRoutes).filter(
      (route) =>
        route !== communityRoutes.searchGroups &&
        route !== communityRoutes.discoverGroups &&
        /\/(?:groups|schools|invites|join-requests)(?:\/|$)/u.test(
          route.path,
        ) &&
        !Object.values(managementRoutes).some(
          (definition) => definition === route,
        ),
    );
    expect(routes).toHaveLength(16);
    for (const route of routes) {
      const url = route.path.replaceAll(/:\w+/gu, 'x'.repeat(65));
      const request = { method: route.method, url };
      for (const headers of [
        { authorization: 'Bearer actor' },
        { 'x-service-token': 'gateway' },
      ]) {
        const response = await app.server.inject({ ...request, headers });
        expect(response.json()).toMatchObject({ code: 'p1.invalid_session' });
      }
      const response = await app.server.inject({
        ...request,
        headers: {
          'x-service-token': 'gateway',
          authorization: 'Bearer actor',
        },
      });
      expect(response.json()).toMatchObject({
        code:
          route === communityRoutes.acceptInvite
            ? 'p1.not_found'
            : 'p1.invalid_request',
      });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(verifyService).toHaveBeenLastCalledWith('gateway', route);
    }
    expect(read).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(canJoin).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
