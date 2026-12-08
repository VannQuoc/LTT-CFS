import { randomUUID } from 'node:crypto';
import { mediaRoutes, mediaServiceRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { registerMediaRoutes } from '../src/http/routes.js';
import type { PgMedia } from '../src/infrastructure/pg-media.js';

it('chỉ Gateway có phiên gọi API tải lên và chỉ Content gọi tuyến gắn ảnh', async () => {
  const owner = randomUUID();
  const id = randomUUID();
  const ticket = vi.fn<PgMedia['ticket']>(async () => ({
    id,
    url: 'https://r2.example/upload',
    expiresAt: new Date().toISOString(),
    headers: {
      'content-length': '10',
      'content-type': 'image/png',
      'if-none-match': '*',
    },
  }));
  const reserve = vi.fn<PgMedia['reserve']>(async () => true);
  const media = { ticket, reserve } as unknown as PgMedia;
  const app = await createServiceApp(
    {
      routes(server) {
        registerMediaRoutes(
          server,
          media,
          async (token) =>
            token === 'gateway' || token === 'content' ? token : undefined,
          async (token) =>
            token === 'jwt'
              ? { userId: owner, sessionId: randomUUID() }
              : undefined,
        );
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    createLogger('info', { write() {} }),
  );
  try {
    const payload = { purpose: 'post', bytes: 10, type: 'image/png' };
    const upload = {
      method: 'POST',
      url: mediaRoutes.ticket.path,
      payload,
    } as const;
    expect((await app.server.inject(upload)).statusCode).toBe(401);
    expect(
      (
        await app.server.inject({
          ...upload,
          headers: {
            'x-service-token': 'content',
            authorization: 'Bearer jwt',
          },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.server.inject({
          ...upload,
          headers: {
            'x-service-token': 'gateway',
            authorization: 'Bearer jwt',
          },
        })
      ).statusCode,
    ).toBe(200);
    expect(ticket).toHaveBeenCalledExactlyOnceWith(owner, payload);
    const binding = {
      method: 'POST',
      url: mediaServiceRoutes.reserve.path,
      payload: { ownerId: owner, targetId: randomUUID(), assets: [id] },
    } as const;
    expect(
      (
        await app.server.inject({
          ...binding,
          headers: { 'x-service-token': 'gateway' },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await app.server.inject({
          ...binding,
          headers: { 'x-service-token': 'content' },
        })
      ).json(),
    ).toEqual({ accepted: true });
    expect(reserve).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});
