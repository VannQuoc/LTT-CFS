import { randomUUID } from 'node:crypto';
import { internalRoutes, mediaRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';

it('Gateway mở đủ tuyến thông báo và kiểm tra phản hồi', async () => {
  const id = randomUUID();
  const call = vi.fn(async () =>
    Response.json({
      id,
      state: 'queued',
      scanStatus: 'pending',
      blurhash: null,
      variants: [],
    }),
  );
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
        route.target === 'media' &&
        'path' in route &&
        route.permission !== 'SERVICE' &&
        route.callers.includes('gateway')
          ? [`${route.method} ${route.path.replace('/internal/v1/', '/api/')}`]
          : [],
      )
      .sort();
    expect(expected).not.toHaveLength(0);
    expect(
      registered.filter((route) => route.includes('/api/media')).sort(),
    ).toEqual(expected);
    expect(
      registered.some((route) => route.includes('/post-reservations')),
    ).toBe(false);
    expect(registered.some((route) => route.includes('/profile/reserve'))).toBe(
      false,
    );
    const request = {
      method: 'GET',
      url: mediaRoutes.asset.publicPath.replace(':id', id),
      headers: { authorization: 'Bearer jwt' },
    } as const;
    expect(
      (
        await app.server.inject({
          ...request,
          url: request.url + '?ownerId=' + randomUUID(),
        })
      ).statusCode,
    ).toBe(400);
    expect(call).not.toHaveBeenCalled();
    expect((await app.server.inject(request)).json()).toMatchObject({
      id,
      state: 'queued',
    });
    call.mockResolvedValueOnce(Response.json({ id, ownerId: randomUUID() }));
    expect((await app.server.inject(request)).statusCode).toBe(503);
  } finally {
    await app.close();
  }
});
