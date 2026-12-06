import { communityRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { Relations } from '../src/modules/relations/application/relations.js';
import { registerRelationRoutes } from '../src/modules/relations/http/routes.js';
import { TestRelationSettings } from './relation-settings.js';

it('xác thực và kiểm tra đầu vào tại cả 20 tuyến quan hệ trước khi gọi kho', async () => {
  const read = vi.fn();
  const transaction = vi.fn();
  const getOrCreateMine = vi.fn();
  const relations = new Relations(
    { read, transaction },
    new TestRelationSettings(),
    getOrCreateMine,
  );
  const logger = createLogger('silent');
  const log = vi.spyOn(logger, 'log');
  const verifyService = vi.fn(async (token: string) =>
    token === 'gateway' ? 'gateway' : undefined,
  );
  const app = await createServiceApp(
    {
      routes: (server) =>
        registerRelationRoutes(server, {
          relations,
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
    const routes = [
      communityRoutes.follow,
      communityRoutes.unfollow,
      communityRoutes.followers,
      communityRoutes.following,
      communityRoutes.accountCounts,
      communityRoutes.followRequests,
      communityRoutes.approveFollowRequest,
      communityRoutes.rejectFollowRequest,
      communityRoutes.removeFollower,
      communityRoutes.friend,
      communityRoutes.unfriend,
      communityRoutes.friendRequests,
      communityRoutes.friends,
      communityRoutes.block,
      communityRoutes.unblock,
      communityRoutes.blocks,
      communityRoutes.mute,
      communityRoutes.unmute,
      communityRoutes.mutes,
      communityRoutes.relations,
    ];
    for (const route of routes) {
      const request = {
        method: route.method,
        url: route.path.includes(':')
          ? route.path.replaceAll(/:\w+/gu, 'bad')
          : route.path + '?limit=0',
      };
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
      expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(verifyService).toHaveBeenLastCalledWith('gateway', route);
    }
    expect(getOrCreateMine).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});
