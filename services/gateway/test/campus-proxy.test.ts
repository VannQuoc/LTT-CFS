import { randomUUID } from 'node:crypto';
import {
  campusRoutes,
  guestPlaceRoute,
  internalRoutes,
  timetableRoutes,
} from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';

it('đăng ký đủ tuyến Campus và giữ ETag sau khi xác thực', async () => {
  const calls = vi.fn(
    async () =>
      new Response(null, { status: 304, headers: { etag: '"test"' } }),
  );
  const service = createGatewayService({
    call: calls,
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
  const app = await createServiceApp(
    {
      ...service,
      routes(server) {
        server.addHook('onRoute', ({ method, url }) => {
          if (url.includes('/api/v1/campus/'))
            for (const verb of [method].flat())
              registered.push(`${verb} ${url}`);
        });
        service.routes(server);
      },
    },
    createLogger('silent'),
  );
  const http = app.server;
  try {
    expect(registered.sort()).toEqual(
      internalRoutes.routes
        .flatMap((route) =>
          route.target === 'campus' &&
          'path' in route &&
          route.permission !== 'SERVICE' &&
          route.callers.includes('gateway')
            ? [`${route.method} ${route.path.replace('/internal/', '/api/')}`]
            : [],
        )
        .sort(),
    );
    expect(
      registered.some((entry) => entry.includes(guestPlaceRoute.path)),
    ).toBe(false);
    expect(registered.some((entry) => entry.includes('/guest-places/'))).toBe(
      false,
    );
    const schoolId = randomUUID();
    const path = (template: string) => template.replace(':schoolId', schoolId);
    const result = await http.inject({
      method: 'GET',
      url: path(campusRoutes.teachers.publicPath),
      headers: { authorization: 'Bearer test', 'if-none-match': '"test"' },
    });
    expect(result.statusCode).toBe(304);
    expect(result.headers.etag).toBe('"test"');
    expect(calls).toHaveBeenCalledWith(
      'campus',
      campusRoutes.teachers,
      expect.objectContaining({ ifNoneMatch: '"test"', params: { schoolId } }),
    );
    calls.mockResolvedValueOnce(
      Response.json([], { headers: { etag: '"places"' } }),
    );
    const near = { lat: 10, lng: 105, meters: 300 };
    const places = await http.inject({
      method: 'POST',
      url: path(campusRoutes.searchPlaces.publicPath),
      headers: { authorization: 'Bearer test' },
      payload: { near },
    });
    expect(places.statusCode).toBe(200);
    expect(places.headers.etag).toBe('"places"');
    expect(calls).toHaveBeenLastCalledWith(
      'campus',
      campusRoutes.searchPlaces,
      expect.objectContaining({ body: { near }, query: {} }),
    );
    const url = 'https://media.example.test/private-file';
    calls.mockResolvedValueOnce(Response.json({ url }));
    const original = await http.inject({
      method: 'GET',
      url: path(timetableRoutes.original.publicPath).replace(
        ':id',
        randomUUID(),
      ),
      headers: { authorization: 'Bearer test' },
    });
    expect(original.statusCode).toBe(303);
    expect(original.headers.location).toBe(url);
    expect(original.headers['cache-control']).toBe('no-store');
  } finally {
    await app.close();
  }
});
