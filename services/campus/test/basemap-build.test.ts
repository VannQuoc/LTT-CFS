import { settingsRegistry } from '@ltt/contracts';
import { PMTiles } from 'pmtiles';
import type { Source } from 'pmtiles';
import { describe, expect, it, vi } from 'vitest';
import {
  basemapTick,
  produceBasemap,
} from '../src/infrastructure/basemap-build.js';
import type { BasemapDeps } from '../src/infrastructure/basemap-build.js';
import type { BasemapJob, Basemaps } from '../src/infrastructure/basemaps.js';
import { tilesIn, writePmtiles } from '../src/infrastructure/pmtiles.js';

const world = { west: 105.5, south: 9.8, east: 106.0, north: 10.3 };
const area = { west: 105.77, south: 10.02, east: 105.8, north: 10.05 };
const sourceTiles = [...tilesIn(world, 0, 14)].map((tile) => ({
  ...tile,
  data: new TextEncoder().encode(`${tile.z}/${tile.x}/${tile.y}`),
}));
const source = writePmtiles(sourceTiles, {
  bounds: world,
  minZoom: 0,
  maxZoom: 14,
  tileType: 1,
  metadata: { vector_layers: [{ id: 'roads' }] },
}).bytes;
const config = {
  ...settingsRegistry['campus.map.build'].default,
  sourceUrl: 'https://tiles.example/{date}.pmtiles',
  assetsUrl: 'https://assets.example/main',
  fontStacks: ['Noto Sans Regular'],
  glyphRanges: ['0-255', '7680-7935'],
  flavors: ['light' as const],
};
const job: BasemapJob = {
  id: '0190f5c4-0000-7000-8000-000000000001',
  schoolId: '0190f5c4-0000-7000-8000-000000000002',
  bounds: area,
  maxZoom: 15,
  lease: '0190f5c4-0000-7000-8000-000000000003',
};

function setup(options: { missingSprite?: boolean } = {}) {
  const stored = new Map<string, { body: Uint8Array; headers: Headers }>();
  const fetch = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://tiles.example/20261213.pmtiles') {
        const range = /^bytes=(\d+)-(\d+)$/u.exec(
          new Headers(init?.headers).get('range') ?? '',
        );
        if (!range) return new Response(source, { status: 200 });
        const start = Number(range[1]);
        return new Response(
          Uint8Array.prototype.slice.call(source, start, Number(range[2]) + 1),
          { status: 206, headers: { etag: '"v1"' } },
        );
      }
      if (url.startsWith('https://tiles.example/'))
        return new Response('', { status: 404 });
      if (url.startsWith('https://assets.example/main/')) {
        const path = decodeURIComponent(
          url.slice('https://assets.example/main/'.length),
        );
        if (path.endsWith('7680-7935.pbf'))
          return new Response('', { status: 404 });
        if (options.missingSprite && path.endsWith('@2x.png'))
          return new Response('', { status: 404 });
        return new Response(new TextEncoder().encode(path));
      }
      if (url.startsWith('https://r2.example/') && init?.method === 'PUT') {
        stored.set(url.slice('https://r2.example/'.length), {
          body: new Uint8Array(init.body as Uint8Array),
          headers: new Headers(init.headers),
        });
        return new Response('', { status: 200 });
      }
      return new Response('', { status: 500 });
    },
  );
  const uploads = vi.fn<BasemapDeps['uploads']>(async (body) => ({
    baseUrl: `https://cdn.example/basemap/${body.schoolId}/${body.buildId}`,
    uploads: body.files.map((file) => ({
      path: file.path,
      url: `https://r2.example/${file.path}`,
    })),
  }));
  const deps: BasemapDeps = {
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => new Date('2026-12-14T03:00:00Z'),
    uploads,
  };
  return { stored, uploads, deps };
}

function memory(bytes: Uint8Array): Source {
  return {
    getKey: () => 'memory',
    async getBytes(offset, length) {
      return {
        data: Uint8Array.prototype.slice.call(bytes, offset, offset + length)
          .buffer,
      };
    },
  };
}

describe('tạo nền bản đồ', () => {
  it('lấy bản dựng gần nhất còn có, cắt đúng vùng và tải lên bucket', async () => {
    const { stored, uploads, deps } = setup();
    const result = await produceBasemap(job, config, deps);
    const base = `https://cdn.example/basemap/${job.schoolId}/${job.id}`;
    expect(result).toMatchObject({
      source: 'https://tiles.example/20261213.pmtiles',
      tilesUrl: `${base}/tiles.pmtiles`,
      assetsUrl: base,
    });
    expect(uploads).toHaveBeenCalledOnce();
    expect([...stored.keys()].sort()).toEqual([
      'fonts/Noto Sans Regular/0-255.pbf',
      'sprites/v4/light.json',
      'sprites/v4/light.png',
      'sprites/v4/light@2x.json',
      'sprites/v4/light@2x.png',
      'tiles.pmtiles',
    ]);
    const tiles = stored.get('tiles.pmtiles')!;
    expect(tiles.headers.get('if-none-match')).toBe('*');
    expect(tiles.headers.get('content-type')).toBe('application/vnd.pmtiles');
    const archive = new PMTiles(memory(tiles.body));
    const header = await archive.getHeader();
    expect(header.maxZoom).toBe(14);
    const wanted = [...tilesIn(area, 0, 14)];
    expect(header.numAddressedTiles).toBe(wanted.length);
    expect(result.tileCount).toBe(wanted.length);
    const sample = wanted.at(-1)!;
    const found = await archive.getZxy(sample.z, sample.x, sample.y);
    expect(new TextDecoder().decode(found!.data)).toBe(
      `${sample.z}/${sample.x}/${sample.y}`,
    );
    expect(await archive.getMetadata()).toEqual({
      vector_layers: [{ id: 'roads' }],
    });
  });

  it('từ chối vùng quá nhiều ô và báo thiếu sprite', async () => {
    await expect(
      produceBasemap(job, { ...config, maxTiles: 10 }, setup().deps),
    ).rejects.toMatchObject({ code: 'too_many_tiles' });
    await expect(
      produceBasemap(job, config, setup({ missingSprite: true }).deps),
    ).rejects.toMatchObject({ code: 'assets_unavailable' });
    await expect(
      produceBasemap(job, { ...config, lookbackDays: 0 }, setup().deps),
    ).rejects.toMatchObject({ code: 'source_unavailable' });
  });

  it('ghi lỗi vào bản dựng và dọn bản cũ sau khi xong', async () => {
    const finish = vi.fn<Basemaps['finish']>(async () => true);
    const remove = vi.fn<Basemaps['remove']>(async () => {});
    const store = {
      claim: vi.fn(async () => job),
      finish,
      surplus: vi.fn(async () => ['old-1', 'old-2']),
      remove,
    } as unknown as Basemaps;
    const purge = vi.fn(async () => {});
    const warn = vi.fn();
    const failing = { ...setup().deps, purge, warn };
    expect(await basemapTick(store, { ...config, maxTiles: 10 }, failing)).toBe(
      true,
    );
    expect(finish).toHaveBeenLastCalledWith(job, { failure: 'too_many_tiles' });
    expect(remove).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();

    expect(await basemapTick(store, config, failing)).toBe(true);
    expect(finish.mock.lastCall?.[1]).toMatchObject({
      tileCount: expect.any(Number),
    });
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith(job.schoolId, 'old-1', purge);
  });
});
