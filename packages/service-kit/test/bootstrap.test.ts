import { deferred } from '@ltt/testing';
import { expect, it } from 'vitest';
import { createServiceApp } from '../src/bootstrap.js';
import { createLogger } from '../src/logger.js';

it('đợi dependency và xuống readiness trước khi dừng worker và đóng tài nguyên', async () => {
  const order: string[] = [];
  const entered = deferred<void>();
  const finish = deferred<void>();
  let dependency = true;
  const app = await createServiceApp(
    {
      initialize: async () => {
        order.push('initialize');
      },
      isReady: async () => dependency,
      stop: async () => {
        order.push('stop');
      },
      close: async () => {
        order.push('close');
      },
      routes(server) {
        server.get('/work', { config: { permission: 'PUBLIC' } }, async () => {
          entered.resolve();
          await finish.promise;
          order.push('request');
          return { ok: true };
        });
      },
    },
    createLogger('silent'),
  );
  try {
    await app.app.listen(0, '127.0.0.1');
    const address = await app.app.getUrl();
    const health = () => fetch(`${address}/health/ready`);
    expect((await health()).status).toBe(200);
    dependency = false;
    expect((await health()).status).toBe(503);
    const response = fetch(`${address}/work`);
    await entered.promise;
    const closing = app.close();
    finish.resolve();
    expect((await response).status).toBe(200);
    await closing;
    expect(order).toEqual(['initialize', 'request', 'stop', 'close']);
  } finally {
    finish.resolve();
    await app.close();
  }
});
