import { randomUUID } from 'node:crypto';
import { internalRoutes, notificationRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';

it('Gateway mở đủ tuyến thông báo và kiểm tra phản hồi', async () => {
  const call = vi.fn(async () => Response.json({ count: 0 }));
  const service = createGatewayService({
    call,
    authenticate: async () => ({
      userId: randomUUID(),
      sessionId: randomUUID(),
    }),
    rateLimit: { beforeAuth: () => 0, afterAuth: async () => 0 },
    publicOrigin: 'https://ltt.example',
    trustedPeers: [],
    initialize: async () => {},
    isReady: async () => true,
    stop: async () => {},
    close: async () => {},
  });
  const registered: string[] = [];
  const output: string[] = [];
  const app = await createServiceApp(
    {
      ...service,
      routes(server) {
        server.addHook('onRoute', ({ method, url }) => {
          for (const verb of [method].flat()) registered.push(`${verb} ${url}`);
        });
        service.routes(server);
      },
    },
    createLogger('info', { write: (line) => output.push(line) }),
  );
  try {
    const expected = internalRoutes.routes
      .flatMap((route) =>
        route.target === 'notification' &&
        'path' in route &&
        route.callers.includes('gateway')
          ? [`${route.method} ${route.path.replace('/internal/', '/api/')}`]
          : [],
      )
      .sort();
    expect(expected).not.toHaveLength(0);
    expect(
      registered
        .filter((route) => route.includes('/api/v1/notifications'))
        .sort(),
    ).toEqual(expected);
    expect(
      registered.some((route) => route.includes('/notification-recipient')),
    ).toBe(false);
    const request = {
      method: 'GET',
      url: notificationRoutes.unread.publicPath,
      headers: { authorization: 'Bearer jwt' },
    } as const;
    const forbidden = await app.server.inject({
      ...request,
      url: request.url + '?recipientId=' + randomUUID(),
    });
    expect(forbidden.statusCode).toBe(400);
    expect(call).not.toHaveBeenCalled();
    expect((await app.server.inject(request)).json()).toEqual({ count: 0 });
    const authorId = randomUUID();
    call.mockResolvedValueOnce(Response.json({ count: 0, authorId }));
    const malformed = await app.server.inject(request);
    expect(malformed.statusCode).toBe(503);
    expect(malformed.body).not.toContain(authorId);
    expect(output.join('')).not.toContain(authorId);
  } finally {
    await app.close();
  }
});
