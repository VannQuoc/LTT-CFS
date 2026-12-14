import { randomUUID } from 'node:crypto';
import { internalRoutes, moderationRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';

it('mở mỗi tuyến Moderation đúng một lần, bỏ tuyến bằng chứng nội bộ và kiểm DTO', async () => {
  const call = vi.fn(async () => Response.json({ id: randomUUID() }));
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
        route.target === 'moderation' &&
        'path' in route &&
        route.callers.includes('gateway')
          ? [`${route.method} ${route.path.replace('/internal/', '/api/')}`]
          : [],
      )
      .sort();
    expect(expected).not.toHaveLength(0);
    expect(
      registered
        .filter((route) => route.includes('/api/v1/moderation/'))
        .sort(),
    ).toEqual(expected);
    expect(registered.some((route) => route.includes('/holds/'))).toBe(false);
    const request = {
      method: 'POST',
      url: moderationRoutes.report.publicPath,
      headers: { authorization: 'Bearer jwt' },
      payload: {
        targetId: randomUUID(),
        targetType: 'post',
        version: 1,
        reason: 'spam',
      },
    } as const;
    expect(
      (
        await app.server.inject({
          ...request,
          payload: { ...request.payload, version: 0 },
        })
      ).statusCode,
    ).toBe(400);
    expect(call).not.toHaveBeenCalled();
    expect((await app.server.inject(request)).statusCode).toBe(200);
    expect(call).toHaveBeenCalledTimes(1);
    const authorId = randomUUID();
    call.mockResolvedValueOnce(Response.json({ id: randomUUID(), authorId }));
    const malformed = await app.server.inject(request);
    expect(malformed.statusCode).toBe(503);
    expect(malformed.body).not.toContain(authorId);
    expect(output.join('')).not.toContain(authorId);
    const rules = moderationRoutes.rules;
    const items = [
      {
        id: 'spam',
        title: 'Tin rác',
        description: 'Không đăng lặp.',
        order: 0,
        active: true,
      },
    ];
    call.mockResolvedValueOnce(Response.json({ items }));
    const query = '?caseId=' + randomUUID();
    const response = await app.server.inject({
      url: rules.publicPath + query,
      headers: request.headers,
    });
    expect(response.json()).toEqual({ items });
    expect(
      (
        await app.server.inject({
          url: rules.publicPath + query + '&tier=platform',
          headers: request.headers,
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});
