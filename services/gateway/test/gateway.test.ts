import { createLogger, createServiceApp, EnvError } from '@ltt/service-kit';
import { expect, it } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import { httpEnv as env } from '../src/env.js';

const httpEnv = {
  APP_ENV: 'dev',
  HTTP_HOST: '127.0.0.1',
  HTTP_PORT: '3000',
  LOG_LEVEL: 'silent',
  SHUTDOWN_TIMEOUT_MS: '1000',
};

it('chỉ cần cấu hình HTTP và vận hành để chạy khung', () => {
  expect(env.read(httpEnv)).toMatchObject({
    HTTP_HOST: '127.0.0.1',
    HTTP_PORT: 3000,
    SHUTDOWN_TIMEOUT_MS: 1000,
  });
});

it.each([undefined, '65536'])('từ chối cổng HTTP %s', (HTTP_PORT) => {
  expect(() => env.read({ ...httpEnv, HTTP_PORT })).toThrow(EnvError);
});

it.each([undefined, ''])('từ chối địa chỉ HTTP %s', (HTTP_HOST) => {
  expect(() => env.read({ ...httpEnv, HTTP_HOST })).toThrow(EnvError);
});

it('trả health và readiness, từ chối API chưa đăng ký', async () => {
  const app = await createServiceApp(
    createGatewayService({
      async call() {
        throw new Error('Tuyến lạ không được gọi nội bộ.');
      },
      async authenticate() {
        return undefined;
      },
      rateLimit: { beforeAuth: () => 0, afterAuth: async () => 0 },
      publicOrigin: 'https://ltt.example',
      trustedPeers: ['127.0.0.1'],
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    }),
    createLogger('silent'),
  );
  try {
    for (const url of ['/health/live', '/health/ready']) {
      const response = await app.server.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ok: true });
    }
    const unknown = await app.server.inject({
      method: 'GET',
      url: '/api/v1/unknown',
    });
    expect(unknown.statusCode).toBe(404);
  } finally {
    await app.close();
  }
});
