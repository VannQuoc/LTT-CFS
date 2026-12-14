import { randomUUID } from 'node:crypto';
import { mediaServiceRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { registerMediaRoutes } from '../src/http/routes.js';
import { basemapStorage } from '../src/infrastructure/basemap.js';
import type { PgMedia } from '../src/infrastructure/pg-media.js';

function fakeStore(keys: string[]) {
  return {
    presignPut: vi.fn(
      async (key: string) => `https://r2.example/${key}?signed=1`,
    ),
    async *listKeys(prefix: string) {
      for (const key of keys) if (key.startsWith(prefix)) yield key;
    },
    deleteObject: vi.fn(async () => {}),
  };
}

async function appWith(storage: ReturnType<typeof basemapStorage>) {
  return createServiceApp(
    {
      routes(server) {
        registerMediaRoutes(
          server,
          {} as PgMedia,
          async (token) =>
            token === 'campus' || token === 'gateway' ? token : undefined,
          async () => undefined,
          undefined,
          undefined,
          storage,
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
}

it('chỉ Campus xin được URL tải nền bản đồ, đúng thư mục của bản dựng', async () => {
  const school = randomUUID();
  const build = randomUUID();
  const store = fakeStore([]);
  const app = await appWith(
    basemapStorage(store, 'https://cdn.example', {
      uploadSeconds: () => 300,
      maxFileBytes: () => 1000,
    }),
  );
  try {
    const request = {
      method: 'POST',
      url: mediaServiceRoutes.basemapUploads.path,
      payload: {
        schoolId: school,
        buildId: build,
        files: [
          {
            path: 'tiles.pmtiles',
            bytes: 900,
            contentType: 'application/vnd.pmtiles',
          },
          {
            path: 'fonts/Noto Sans Regular/0-255.pbf',
            bytes: 10,
            contentType: 'application/x-protobuf',
          },
        ],
      },
    } as const;
    expect(
      (
        await app.server.inject({
          ...request,
          headers: { 'x-service-token': 'gateway' },
        })
      ).statusCode,
    ).toBe(401);
    const ok = await app.server.inject({
      ...request,
      headers: { 'x-service-token': 'campus' },
    });
    expect(ok.statusCode).toBe(200);
    const prefix = `basemap/${school}/${build}/`;
    expect(ok.json()).toEqual({
      baseUrl: `https://cdn.example/basemap/${school}/${build}`,
      uploads: [
        {
          path: 'tiles.pmtiles',
          url: `https://r2.example/${prefix}tiles.pmtiles?signed=1`,
        },
        {
          path: 'fonts/Noto Sans Regular/0-255.pbf',
          url: `https://r2.example/${prefix}fonts/Noto Sans Regular/0-255.pbf?signed=1`,
        },
      ],
    });
    expect(store.presignPut).toHaveBeenCalledWith(
      `${prefix}tiles.pmtiles`,
      900,
      'application/vnd.pmtiles',
      300,
    );

    const big = await app.server.inject({
      ...request,
      payload: {
        ...request.payload,
        files: [{ ...request.payload.files[0], bytes: 1001 }],
      },
      headers: { 'x-service-token': 'campus' },
    });
    expect(big.statusCode).toBe(400);

    const escape = await app.server.inject({
      ...request,
      payload: {
        ...request.payload,
        files: [{ ...request.payload.files[0], path: '../x.pmtiles' }],
      },
      headers: { 'x-service-token': 'campus' },
    });
    expect(escape.statusCode).toBe(400);
  } finally {
    await app.close();
  }
});

it('xoá đúng các file của một bản dựng', async () => {
  const school = randomUUID();
  const build = randomUUID();
  const other = randomUUID();
  const keep = `basemap/${school}/${other}/tiles.pmtiles`;
  const store = fakeStore([
    `basemap/${school}/${build}/tiles.pmtiles`,
    `basemap/${school}/${build}/sprites/v4/light.png`,
    keep,
  ]);
  const app = await appWith(
    basemapStorage(store, 'https://cdn.example', {
      uploadSeconds: () => 300,
      maxFileBytes: () => 1000,
    }),
  );
  try {
    const response = await app.server.inject({
      method: 'POST',
      url: mediaServiceRoutes.basemapDelete.path,
      payload: { schoolId: school, buildId: build },
      headers: { 'x-service-token': 'campus' },
    });
    expect(response.json()).toEqual({ accepted: true });
    expect(store.deleteObject).toHaveBeenCalledTimes(2);
    expect(store.deleteObject).not.toHaveBeenCalledWith(keep);
  } finally {
    await app.close();
  }
});
