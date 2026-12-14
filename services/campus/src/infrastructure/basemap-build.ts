import type { campusBasemapBuildConfig } from '@ltt/contracts';
import { EtagMismatch, PMTiles, TileType } from 'pmtiles';
import type { Source } from 'pmtiles';
import type { z } from 'zod';
import type { BasemapJob, Basemaps } from './basemaps.js';
import { countTiles, tilesIn, writePmtiles } from './pmtiles.js';
import type { ArchiveTile } from './pmtiles.js';
import { pmtilesHeaderBytes, validPmtiles } from './pmtiles-validation.js';

type Config = z.output<typeof campusBasemapBuildConfig>;
type Fetch = typeof fetch;

/** Mã lỗi lưu ở `basemap_builds.failure`; trang quản trị dịch sang lời. */
export type BasemapFailure =
  | 'source_unavailable'
  | 'source_unsupported'
  | 'too_many_tiles'
  | 'empty_area'
  | 'assets_unavailable'
  | 'upload_failed'
  | 'internal';

export class BasemapBuildError extends Error {
  readonly code: BasemapFailure;
  constructor(code: BasemapFailure) {
    super(code);
    this.code = code;
  }
}

export type BasemapUploads = (body: {
  schoolId: string;
  buildId: string;
  files: { path: string; bytes: number; contentType: string }[];
}) => Promise<{ baseUrl: string; uploads: { path: string; url: string }[] }>;

export type BasemapDeps = {
  fetch: Fetch;
  now(): Date;
  uploads: BasemapUploads;
};

/** Nguồn PMTiles đọc từng khoảng byte qua HTTP, có hạn thời gian mỗi lần đọc. */
export function rangeSource(
  url: string,
  fetchImpl: Fetch,
  timeoutMs: number,
): Source {
  return {
    getKey: () => url,
    async getBytes(offset, length, signal?: AbortSignal, etag?: string) {
      const timeout = AbortSignal.timeout(timeoutMs);
      const response = await fetchImpl(url, {
        headers: { range: `bytes=${offset}-${offset + length - 1}` },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (response.status !== 206) {
        await response.body?.cancel();
        throw new Error(`Nguồn bản đồ trả HTTP ${response.status}.`);
      }
      const tag = response.headers.get('etag') ?? undefined;
      if (etag && tag && etag !== tag) {
        await response.body?.cancel();
        throw new EtagMismatch();
      }
      const data = await response.arrayBuffer();
      return tag ? { data, etag: tag } : { data };
    },
  };
}

async function pool<T>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<void>,
) {
  let next = 0;
  let failed = false;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (!failed && next < items.length) {
        const item = items[next++] as T;
        try {
          await work(item);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
}

function day(date: Date) {
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

/** Bản dựng Protomaps mới nhất trong `lookbackDays` ngày còn đọc được. */
async function openSource(config: Config, deps: BasemapDeps) {
  const timeout = config.timeoutSeconds * 1000;
  for (let back = 0; back <= config.lookbackDays; back += 1) {
    const date = new Date(deps.now().getTime() - back * 86_400_000);
    const url = config.sourceUrl.replace('{date}', day(date));
    const archive = new PMTiles(rangeSource(url, deps.fetch, timeout));
    try {
      return { url, archive, header: await archive.getHeader() };
    } catch {
      continue;
    }
  }
  throw new BasemapBuildError('source_unavailable');
}

type File = { path: string; contentType: string; body: Uint8Array };

async function download(
  url: string,
  deps: BasemapDeps,
  timeoutMs: number,
  optional: boolean,
) {
  const response = await deps
    .fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    .catch(() => {
      throw new BasemapBuildError('assets_unavailable');
    });
  if (optional && response.status === 404) {
    await response.body?.cancel();
    return undefined;
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new BasemapBuildError('assets_unavailable');
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Font và sprite cho style Protomaps. Dải glyph không có trên nguồn (404) được
 * bỏ qua: MapLibre tự vẽ ký tự của dải thiếu bằng font máy.
 */
async function assets(config: Config, deps: BasemapDeps) {
  const timeout = config.timeoutSeconds * 1000;
  const wanted: { path: string; contentType: string; optional: boolean }[] = [];
  for (const stack of config.fontStacks)
    for (const range of config.glyphRanges)
      wanted.push({
        path: `fonts/${stack}/${range}.pbf`,
        contentType: 'application/x-protobuf',
        optional: true,
      });
  for (const flavor of config.flavors)
    for (const scale of ['', '@2x'])
      for (const [ext, contentType] of [
        ['json', 'application/json'],
        ['png', 'image/png'],
      ] as const)
        wanted.push({
          path: `sprites/v4/${flavor}${scale}.${ext}`,
          contentType,
          optional: false,
        });
  const files: File[] = [];
  await pool(wanted, config.concurrency, async (item) => {
    const url = `${config.assetsUrl}/${item.path
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;
    const body = await download(url, deps, timeout, item.optional);
    if (body) files.push({ ...item, body });
  });
  return files;
}

/** Xin URL PUT từ Media theo lô rồi tải từng file thẳng lên bucket. */
async function upload(
  job: BasemapJob,
  files: readonly File[],
  config: Config,
  deps: BasemapDeps,
) {
  const batch = 64;
  let baseUrl = '';
  const targets: { file: File; url: string }[] = [];
  try {
    for (let start = 0; start < files.length; start += batch) {
      const chunk = files.slice(start, start + batch);
      const granted = await deps.uploads({
        schoolId: job.schoolId,
        buildId: job.id,
        files: chunk.map((file) => ({
          path: file.path,
          bytes: file.body.length,
          contentType: file.contentType,
        })),
      });
      baseUrl = granted.baseUrl;
      const urls = new Map(granted.uploads.map((u) => [u.path, u.url]));
      for (const file of chunk) {
        const url = urls.get(file.path);
        if (!url) throw new BasemapBuildError('upload_failed');
        targets.push({ file, url });
      }
    }
    await pool(targets, config.concurrency, async ({ file, url }) => {
      const response = await deps.fetch(url, {
        method: 'PUT',
        headers: {
          'content-type': file.contentType,
          'if-none-match': '*',
        },
        body: file.body as Uint8Array<ArrayBuffer>,
        redirect: 'error',
        signal: AbortSignal.timeout(config.timeoutSeconds * 1000),
      });
      await response.body?.cancel();
      if (!response.ok) throw new BasemapBuildError('upload_failed');
    });
  } catch (error) {
    if (error instanceof BasemapBuildError) throw error;
    throw new BasemapBuildError('upload_failed');
  }
  return baseUrl;
}

/** Cắt vùng chọn từ bản dựng OpenStreetMap, kèm font, sprite, rồi tải lên. */
export async function produceBasemap(
  job: BasemapJob,
  config: Config,
  deps: BasemapDeps,
) {
  const { url, archive, header } = await openSource(config, deps);
  if (header.tileType !== TileType.Mvt)
    throw new BasemapBuildError('source_unsupported');
  const minZoom = header.minZoom;
  const maxZoom = Math.min(job.maxZoom, header.maxZoom, config.maxZoom);
  if (maxZoom < minZoom) throw new BasemapBuildError('source_unsupported');
  if (countTiles(job.bounds, minZoom, maxZoom) > config.maxTiles)
    throw new BasemapBuildError('too_many_tiles');
  const timeout = config.timeoutSeconds * 1000;
  const tiles: ArchiveTile[] = [];
  await pool(
    [...tilesIn(job.bounds, minZoom, maxZoom)],
    config.concurrency,
    async ({ z, x, y }) => {
      const found = await archive
        .getZxy(z, x, y, AbortSignal.timeout(timeout))
        .catch(() => {
          throw new BasemapBuildError('source_unavailable');
        });
      if (found) tiles.push({ z, x, y, data: new Uint8Array(found.data) });
    },
  );
  if (tiles.length === 0) throw new BasemapBuildError('empty_area');
  const metadata = await archive.getMetadata().catch(() => ({}));
  const archiveFile = writePmtiles(tiles, {
    bounds: job.bounds,
    minZoom,
    maxZoom,
    tileType: TileType.Mvt,
    metadata,
  });
  if (
    !validPmtiles(
      archiveFile.bytes.subarray(0, pmtilesHeaderBytes),
      archiveFile.bytes.length,
    )
  )
    throw new BasemapBuildError('internal');
  const files: File[] = [
    {
      path: 'tiles.pmtiles',
      contentType: 'application/vnd.pmtiles',
      body: archiveFile.bytes,
    },
    ...(await assets(config, deps)),
  ];
  const baseUrl = await upload(job, files, config, deps);
  return {
    tileCount: archiveFile.tileCount,
    bytes: files.reduce((sum, file) => sum + file.body.length, 0),
    source: url,
    tilesUrl: `${baseUrl}/tiles.pmtiles`,
    assetsUrl: baseUrl,
  };
}

/**
 * Một lượt của tiến trình nền: nhận bản đang chờ, dựng, ghi kết quả và dọn
 * bản cũ vượt `keepBuilds`. Trả `true` khi đã xử lý một bản (gọi lại ngay).
 */
export async function basemapTick(
  store: Basemaps,
  config: Config,
  deps: BasemapDeps & {
    purge(school: string, id: string): Promise<void>;
    /** Lỗi ngoài dự kiến (không phải lỗi nguồn/tải lên đã ghi vào bản dựng). */
    warn(): void;
  },
) {
  const job = await store.claim(config.staleMinutes);
  if (!job) return false;
  let result: Awaited<ReturnType<typeof produceBasemap>>;
  try {
    result = await produceBasemap(job, config, deps);
  } catch (error) {
    const failure =
      error instanceof BasemapBuildError ? error.code : 'internal';
    if (failure === 'internal') deps.warn();
    await store.finish(job, { failure });
    return true;
  }
  if (await store.finish(job, result))
    for (const id of await store.surplus(job.schoolId, config.keepBuilds))
      await store.remove(job.schoolId, id, deps.purge).catch(() => deps.warn());
  return true;
}
