import { randomUUID } from 'node:crypto';
import { communityRoutes, internalRoutes, mediaRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';

it('Gateway mở đủ tuyến thông báo và kiểm tra phản hồi', async () => {
  const id = randomUUID();
  const userId = randomUUID(),
    schoolId = randomUUID();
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
      userId,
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
    call.mockResolvedValueOnce(Response.json({ items: [] }));
    const batchRequest = {
      ...request,
      url: mediaRoutes.assets.publicPath + '?ids=' + id,
    };
    expect((await app.server.inject(batchRequest)).json()).toEqual({
      items: [],
    });
    expect(call).toHaveBeenLastCalledWith(
      'media',
      mediaRoutes.assets,
      expect.objectContaining({
        query: { ids: id },
        authorization: 'Bearer jwt',
      }),
    );
    expect(
      (await app.server.inject({ ...batchRequest, headers: {} })).statusCode,
    ).toBe(401);
    const options = {
      ...request,
      url: mediaRoutes.storyVideoOptions.publicPath,
    };
    call.mockClear();
    expect(
      (await app.server.inject({ ...options, headers: {} })).statusCode,
    ).toBe(401);
    expect(
      (
        await app.server.inject({
          ...options,
          url: options.url + '?schoolId=' + schoolId,
        })
      ).statusCode,
    ).toBe(400);
    expect(call).not.toHaveBeenCalled();
    const limits = {
      enabled: false,
      maxBytes: 1024,
      maxSeconds: 10,
      maxLongEdge: 720,
      maxFps: 30,
      maxBitrateKbps: 2500,
    };
    call.mockResolvedValueOnce(
      Response.json({ keys: ['public', 'school:' + schoolId] }),
    );
    call.mockResolvedValueOnce(
      Response.json(limits, {
        headers: { 'cache-control': 'private, max-age=15' },
      }),
    );
    const result = await app.server.inject(options);
    expect(result.json()).toEqual(limits);
    expect(result.headers['cache-control']).toBe('private, max-age=15');
    expect(result.headers.vary).toContain('Authorization');
    expect(call).toHaveBeenNthCalledWith(
      1,
      'community',
      communityRoutes.audienceKeys,
      expect.objectContaining({ query: { userId } }),
    );
    expect(call).toHaveBeenNthCalledWith(
      2,
      'media',
      mediaRoutes.storyVideoOptions,
      expect.objectContaining({ query: { schoolId } }),
    );
    call.mockResolvedValueOnce(Response.json({ keys: ['school:' + schoolId] }));
    const issued = {
      id,
      url: 'https://r2.example/upload',
      expiresAt: new Date().toISOString(),
      headers: {
        'content-type': 'video/mp4',
        'content-length': '1024',
        'if-none-match': '*',
      },
    };
    call.mockResolvedValueOnce(Response.json(issued));
    const ticket = await app.server.inject({
      ...request,
      method: 'POST',
      url: mediaRoutes.ticket.publicPath,
      payload: { purpose: 'story', type: 'video/mp4', bytes: 1024 },
    });
    expect(ticket.json()).toEqual(issued);
    expect(call).toHaveBeenLastCalledWith(
      'media',
      mediaRoutes.ticket,
      expect.objectContaining({ query: { schoolId } }),
    );
  } finally {
    await app.close();
  }
});
