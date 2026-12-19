import { randomUUID } from 'node:crypto';
import {
  mediaRoutes,
  mediaServiceRoutes,
  settingsRegistry,
} from '@ltt/contracts';
import {
  createLogger,
  createServiceApp,
  SettingsClient,
} from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { registerMediaRoutes } from '../src/http/routes.js';
import { PgMedia } from '../src/infrastructure/pg-media.js';
import { storyVideoPolicy } from '../src/infrastructure/story-video-policy.js';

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
  const school = randomUUID();
  const settings = new SettingsClient(
    {
      connect: async () => [
        {
          key: 'release.storyVideo',
          scope: 'school',
          scopeId: school,
          version: 1,
          value: true,
        },
        ...Object.entries({
          'media.upload.maxVideoMB': 4,
          'media.upload.maxVideoSeconds': 6,
          'media.worker.maxVideoHeight': 720,
          'media.worker.maxVideoFps': 30,
          'media.worker.videoValidation': {
            ...settingsRegistry['media.worker.videoValidation'].default,
            maxBitrateKbps: 2500,
          },
        }).map(([key, value]) => ({
          key,
          value,
          scope: 'platform' as const,
          version: 1,
        })),
      ],
    },
    { reader: 'media', appEnv: 'dev' },
  );
  await settings.start();
  const media = {
    ticket,
    reserve,
    assets: vi.fn(async () => ({ items: [] })),
    storyVideoOptions: PgMedia.prototype.storyVideoOptions,
    settings: {
      video: (scope?: string) => storyVideoPolicy(settings, scope),
      videoOptionsCacheSeconds: () => 15,
    },
  } as unknown as PgMedia;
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
    const batch = '/internal/v1/media/assets?ids=' + id;
    expect((await app.server.inject({ url: batch })).statusCode).toBe(401);
    expect(
      (
        await app.server.inject({
          url: batch,
          headers: {
            'x-service-token': 'gateway',
            authorization: 'Bearer jwt',
          },
        })
      ).statusCode,
    ).toBe(200);
    expect(media.assets).toHaveBeenCalledWith(owner, [id]);
    expect(
      (
        await app.server.inject({
          url: batch + '&ownerId=' + randomUUID(),
          headers: {
            'x-service-token': 'gateway',
            authorization: 'Bearer jwt',
          },
        })
      ).statusCode,
    ).toBe(400);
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
    expect(ticket).toHaveBeenCalledExactlyOnceWith(owner, payload, undefined);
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
    const options = {
      method: 'GET' as const,
      url: mediaRoutes.storyVideoOptions.path,
    };
    expect((await app.server.inject(options)).statusCode).toBe(401);
    const headers = {
      'x-service-token': 'gateway',
      authorization: 'Bearer jwt',
    };
    const scoped = await app.server.inject({
      ...options,
      url: options.url + '?schoolId=' + school,
      headers,
    });
    expect(scoped.json()).toEqual({
      enabled: true,
      maxBytes: 4_194_304,
      maxSeconds: 6,
      maxLongEdge: 720,
      maxFps: 30,
      maxBitrateKbps: 2500,
    });
    expect(scoped.headers['cache-control']).toBe('private, max-age=15');
    expect(
      (await app.server.inject({ ...options, headers })).json(),
    ).toMatchObject({ enabled: false });
  } finally {
    settings.stop();
    await app.close();
  }
});
