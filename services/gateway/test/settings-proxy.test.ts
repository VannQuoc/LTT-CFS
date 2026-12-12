import { randomUUID } from 'node:crypto';
import { internalRoutes, p1Failure, settingsRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import type { GatewayProxy } from '../src/proxy-routes.js';

const call = vi.fn<GatewayProxy['call']>();
const registered: string[] = [];
const authenticate = vi.fn(async () => ({
  userId: 'actor',
  sessionId: 'session',
}));
const headers = { authorization: 'Bearer jwt' };
const url = settingsRoutes.putPreferences.publicPath;
let app: Awaited<ReturnType<typeof createServiceApp>>;

beforeEach(async () => {
  call.mockReset();
  authenticate.mockClear();
  registered.length = 0;
  const service = createGatewayService({
    call,
    authenticate,
    rateLimit: { beforeAuth: () => 0, afterAuth: async () => 0 },
    publicOrigin: 'https://ltt.example',
    trustedPeers: [],
    initialize: async () => {},
    isReady: async () => true,
    stop: async () => {},
    close: async () => {},
  });
  app = await createServiceApp(
    {
      ...service,
      routes(server) {
        server.addHook('onRoute', ({ method, url: path }) => {
          for (const verb of [method].flat())
            registered.push(`${verb} ${path}`);
        });
        service.routes(server);
      },
    },
    createLogger('silent'),
  );
});

afterEach(async () => {
  await app?.close();
});

it('mở đúng một lần mỗi tuyến Settings công khai theo danh mục hợp đồng', () => {
  const expected = internalRoutes.routes.flatMap((route) =>
    route.target === 'settings' &&
    route.permission !== 'SERVICE' &&
    'path' in route
      ? [`${route.method} ${route.path.replace('/internal/v1/', '/api/')}`]
      : [],
  );
  expected.push(
    `GET ${settingsRoutes.platform.registry.publicPath}/registry`,
    `GET ${settingsRoutes.school.registry.publicPath}/registry`,
  );
  expect(expected).not.toHaveLength(0);
  expect(
    registered
      .filter((route) => / \/api\/(?:admin\/)?settings(?:\/|$)/u.test(route))
      .sort(),
  ).toEqual(expected.sort());
});

it('không mở tuyến Settings SERVICE ra công khai', () => {
  for (const route of internalRoutes.routes) {
    if (
      route.target === 'settings' &&
      route.permission === 'SERVICE' &&
      'path' in route
    ) {
      expect(registered).not.toContain(
        `${route.method} ${route.path.replace('/internal/v1/', '/api/')}`,
      );
    }
  }
});

it('trả 400 khi body Settings sai hợp đồng mà không gọi upstream', async () => {
  const result = await app.server.inject({
    method: 'PUT',
    url,
    headers,
    payload: { version: -1 },
  });
  expect(result.statusCode).toBe(400);
  expect(result.json()).toEqual(p1Failure('p1.invalid_request'));
  expect(call).not.toHaveBeenCalled();
  expect(authenticate).not.toHaveBeenCalled();
});

it('trả 400 khi query Settings sai hợp đồng mà không gọi upstream', async () => {
  const result = await app.server.inject({
    url: url + '?groupId=invalid',
    headers,
  });
  expect(result.statusCode).toBe(400);
  expect(result.json()).toEqual(p1Failure('p1.invalid_request'));
  expect(call).not.toHaveBeenCalled();
  expect(authenticate).not.toHaveBeenCalled();
});

it('chuyển tiếp body Settings hợp lệ và đặt no-store', async () => {
  call.mockResolvedValueOnce(
    Response.json({ version: 1, values: {}, effective: {}, lockedBy: {} }),
  );
  const saved = await app.server.inject({
    method: 'PUT',
    url,
    headers,
    payload: { version: 0, values: {} },
  });
  expect(saved.statusCode).toBe(200);
  expect(saved.headers['cache-control']).toBe('no-store');
  expect(call).toHaveBeenCalledWith(
    'settings',
    settingsRoutes.putPreferences,
    expect.objectContaining({
      authorization: headers.authorization,
      body: { version: 0, values: {} },
    }),
  );
});

it('trả 503 khi body upstream Settings sai hợp đồng', async () => {
  call.mockResolvedValueOnce(Response.json({ version: 'bad' }));
  const result = await app.server.inject({ url, headers });
  expect(result.statusCode).toBe(503);
  expect(result.json()).toEqual(p1Failure('p1.unavailable'));
  expect(call).toHaveBeenCalledOnce();
});

it('chuyển tiếp bản xem trước YAML theo cấp và lỗi xung đột khi xác nhận', async () => {
  const { importPreview, importConfirm } = settingsRoutes.school;
  const scopeId = randomUUID();
  const jobId = randomUUID();
  const payload = { yaml: 'format: 1\noverrides: {}' };
  const preview = { jobId, fileHash: 'a'.repeat(64), diff: [] };
  call.mockResolvedValueOnce(Response.json(preview));
  const result = await app.server.inject({
    method: 'POST',
    url: importPreview.publicPath.replace(':scopeId', scopeId),
    headers,
    payload,
  });
  expect(result.statusCode).toBe(200);
  expect(result.json()).toEqual(preview);
  expect(call).toHaveBeenCalledWith(
    'settings',
    importPreview,
    expect.objectContaining({ params: { scopeId }, body: payload }),
  );
  call.mockResolvedValueOnce(
    Response.json(p1Failure('p1.conflict'), { status: 409 }),
  );
  const conflict = await app.server.inject({
    method: 'POST',
    url: importConfirm.publicPath
      .replace(':scopeId', scopeId)
      .replace(':jobId', jobId),
    headers,
    payload: { confirmed: true },
  });
  expect(conflict.statusCode).toBe(409);
  expect(call).toHaveBeenLastCalledWith(
    'settings',
    importConfirm,
    expect.objectContaining({ params: { scopeId, jobId } }),
  );
});
