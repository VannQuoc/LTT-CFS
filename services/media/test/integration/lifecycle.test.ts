import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import { settingsRegistry } from '@ltt/contracts';
import { portOf, startPostgres } from '@ltt/testing';
import sharp from 'sharp';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PgMedia } from '../../src/infrastructure/pg-media.js';
import { runMediaJob } from '../../src/infrastructure/worker.js';

const dbName = () =>
  new URL('../../src/db/migrations/0000_media.sql', import.meta.url);
let database: ReturnType<typeof openPostgres>;
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let png: Buffer;

beforeAll(async () => {
  postgres = await startPostgres();
  database = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 8,
    maxWaiting: 16,
    timeoutMs: 5000,
    idleTimeoutMs: 1000,
  });
  await database.execute(sql.raw(await readFile(dbName(), 'utf8')));
  await database.execute(
    sql.raw(
      await readFile(
        new URL(
          '../../src/db/migrations/0001_story_video_scope.sql',
          import.meta.url,
        ),
        'utf8',
      ),
    ),
  );
  png = await sharp({
    create: { width: 32, height: 32, channels: 3, background: '#999' },
  })
    .png()
    .toBuffer();
}, 30_000);
afterAll(async () => {
  await database?.close();
  await postgres?.stop();
});

function fixture() {
  const buckets = {
    private: new Map<string, Uint8Array>(),
    public: new Map<string, Uint8Array>(),
  };
  const types = new Map<string, string>();
  const make = (
    bucket: keyof typeof buckets,
  ): PgMedia['stores']['private'] => ({
    presignPut: async (key, _bytes, type) => {
      types.set(key, type);
      return 'https://r2.example/' + key;
    },
    presignGet: async (key) => 'https://signed.example/' + key,
    headObject: async (key) => {
      const data = buckets[bucket].get(key);
      return (
        data && {
          etag: '"' + Buffer.from(data).toString('base64') + '"',
          size: data.byteLength,
          type: types.get(key) ?? 'image/png',
        }
      );
    },
    getObject: async (key) => {
      const body = buckets[bucket].get(key);
      if (!body) throw new Error('Thiếu object thử.');
      return body;
    },
    async *readStream(key) {
      const body = buckets[bucket].get(key);
      if (!body) throw new Error('Thiếu object thử.');
      yield body;
    },
    putObject: async (key, body) => {
      buckets[bucket].set(key, Uint8Array.from(body as Uint8Array));
    },
    copyObject: async (source, from, to) => {
      const body = buckets[source as keyof typeof buckets].get(from);
      if (!body) throw new Error('Thiếu object nguồn.');
      buckets[bucket].set(to, body);
    },
    deleteObject: async (key) => {
      buckets[bucket].delete(key);
    },
  });
  const stores = { private: make('private'), public: make('public') };
  const purge = vi.fn<PgMedia['cdn']['purge']>(async () => {});
  const media = new PgMedia(
    database,
    stores,
    { private: 'private', public: 'public' },
    'https://cdn.example/',
    { purge },
    {
      uploadSeconds: () => 600,
      imageTypes: () => ['image/png'],
      maxBytes: () => 1_048_576,
      assetBatchLimit: () => 4,
      signedSeconds: () => 3600,
      storyTypeBatch: () => 20,
      orphanHours: () => 24,
      sweepBatchSize: () => 100,
      expiredGraceMinutes: () => 60,
      moderatedDays: () => 180,
      timeoutSeconds: () => 20,
      pixels: () => 40_000_000,
      edge: () => 1600,
      blurhash: () => ({ previewEdge: 32, componentsX: 4, componentsY: 3 }),
      webp: () => ({ quality: 80, alphaQuality: 100, effort: 4 }),
      native: () => ({
        threads: 1,
        cacheMemoryMiB: 0,
        cacheFiles: 0,
        cacheItems: 0,
      }),
      retryMs: () => 10_000,
      scannerEnabled: () => false,
      video: () => ({
        ...settingsRegistry['media.worker.videoValidation'].default,
        enabled: true,
        maxBytes: 12_000_000,
        maxSeconds: 15,
        maxLongEdge: 1080,
        maxFps: 60,
        timeoutMs: 5000,
      }),
    },
  );
  const failed = vi.fn();
  const run = async () => {
    while (await runMediaJob(media, failed)) {
      /* Dọn các tác vụ tới hạn. */
    }
    expect(failed).not.toHaveBeenCalled();
  };
  const owner = randomUUID();
  const ticket = async () => {
    const issued = await media.ticket(owner, {
      purpose: 'post',
      bytes: png.byteLength,
      type: 'image/png',
    });
    return { id: issued.id, key: new URL(issued.url).pathname.slice(1) };
  };
  const upload = async () => {
    const { key, id } = await ticket();
    buckets.private.set(key, png);
    await media.complete(owner, id);
    await run();
    return { id, key };
  };
  return { buckets, stores, purge, media, failed, run, owner, ticket, upload };
}

it('đọc media theo lô bằng một lookup, bỏ ảnh riêng của người khác và id không tồn tại', async () => {
  const { media, owner, upload } = fixture();
  const mine = await upload();
  const other = await fixture().upload();
  const ids = [mine.id, other.id, randomUUID(), mine.id];
  const execute = vi.spyOn(database, 'execute');
  try {
    const result = await media.assets(owner, ids);
    expect(execute).toHaveBeenCalledOnce();
    expect(result.items.map((item) => item.id)).toEqual([mine.id]);
    expect(result.items[0]).toEqual(await media.asset(owner, mine.id));
    media.settings.assetBatchLimit = () => 1;
    await expect(media.assets(owner, ids)).rejects.toMatchObject({
      code: 'p1.invalid_request',
    });
    await database.execute(
      sql`UPDATE media_assets SET expires_at = statement_timestamp() - interval '1 second' WHERE id = ${mine.id}`,
    );
    expect((await media.assets(owner, [mine.id])).items).toEqual([]);
  } finally {
    execute.mockRestore();
  }
});

it('xác minh MP4 theo ETag, giữ byte gốc và chỉ phát video đã gắn poster ảnh', async () => {
  const { media, owner, stores, buckets, run } = fixture();
  const school = randomUUID();
  const basePolicy = media.settings.video!;
  media.settings.video = (scope) => ({
    ...basePolicy(scope),
    enabled: scope === school,
  });
  const source = await readFile(
    new URL('../fixtures/story-video.mp4', import.meta.url),
  );
  const invalid = Buffer.from(source);
  invalid.write('qt  ', 8);
  async function upload(body: Buffer, type: 'video/mp4' | 'image/png') {
    const ticket = await media.ticket(
      owner,
      { purpose: 'story', bytes: body.length, type },
      type === 'video/mp4' ? school : undefined,
    );
    buckets.private.set(new URL(ticket.url).pathname.slice(1), body);
    await media.complete(owner, ticket.id);
    await run();
    return ticket.id;
  }
  expect(
    (await media.asset(owner, await upload(invalid, 'video/mp4'))).state,
  ).toBe('rejected');
  const copy = vi.spyOn(stores.private, 'copyObject');
  const get = vi.spyOn(stores.private, 'getObject');
  const video = await upload(source, 'video/mp4');
  expect(get).not.toHaveBeenCalled();
  expect(copy).toHaveBeenCalledWith(
    'private',
    expect.any(String),
    expect.stringMatching(/\.mp4$/u),
    expect.any(AbortSignal),
    expect.stringMatching(/^"/u),
  );
  expect(Buffer.from(buckets.private.get(copy.mock.calls[0]![2])!)).toEqual(
    source,
  );
  const poster = await upload(png, 'image/png');
  const target = randomUUID();
  const expiresAt = new Date(Date.now() + 60_000).toISOString();
  expect(await media.reserve(owner, target, [video], 'story', expiresAt)).toBe(
    false,
  );
  expect(
    await media.reserve(
      owner,
      target,
      [video, poster],
      'story',
      expiresAt,
      poster,
    ),
  ).toBe(true);
  expect(await media.storyTypes([target])).toEqual({
    items: [{ id: target, mediaType: 'video' }],
  });
  expect(await media.storyAsset(target, video, poster)).toMatchObject({
    url: expect.stringMatching(/\.mp4$/u),
    posterUrl: expect.stringMatching(/\.webp$/u),
  });
  expect(await media.storyAsset(randomUUID(), video, poster)).toEqual({
    url: null,
    posterUrl: null,
  });
});

it('giữ nguyên bản XLSX trong kho riêng và ký tải dưới dạng tệp đính kèm', async () => {
  const { media, owner, buckets, stores } = fixture();
  const sign = vi.spyOn(stores.private, 'presignGet');
  const id = randomUUID();
  const bytes = Buffer.from('du-lieu-goc');
  const put = vi.spyOn(stores.private, 'putObject');
  await expect(media.saveTimetable(owner, id, bytes, 'xlsx')).resolves.toEqual({
    accepted: true,
  });
  expect(put).toHaveBeenCalledWith(
    expect.stringMatching(/\.xlsx$/u),
    bytes,
    {
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
    expect.any(AbortSignal),
  );
  const [key] = put.mock.calls[0]!;
  expect(Buffer.from(buckets.private.get(key)!)).toEqual(bytes);
  expect(buckets.public.has(key)).toBe(false);
  await media.timetableDownload(id, 60);
  expect(sign).toHaveBeenCalledWith(key, 60, 'thoi-khoa-bieu.xlsx');
});

it('từ chối phiếu của chủ khác và sai dung lượng, ghi ETag đúng một lần', async () => {
  const { media, owner, ticket, buckets, run } = fixture();
  const { id, key } = await ticket();
  buckets.private.set(key, png.subarray(1));
  await expect(media.complete(owner, id)).rejects.toMatchObject({
    code: 'p1.invalid_request',
  });
  await expect(media.complete(randomUUID(), id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  buckets.private.set(key, png);
  const completed = await Promise.all([
    media.complete(owner, id),
    media.complete(owner, id),
  ]);
  expect(completed.map((item) => item.state)).toEqual(['queued', 'queued']);
  const [jobs] = await database.execute(
    sql`SELECT count(*)::int AS count FROM media_jobs WHERE asset_id = ${id} AND kind = 'process'`,
  );
  expect(jobs?.count).toBe(1);
  buckets.private.set(key, Buffer.alloc(png.length, 1));
  await run();
  expect((await media.asset(owner, id)).state).toBe('rejected');
  expect(buckets.private.size).toBe(0);
});

it('giữ avatar và ảnh bìa đúng mục đích của chính chủ', async () => {
  const { media, owner, buckets, run } = fixture();
  const assets: string[] = [];
  for (const purpose of ['avatar', 'cover'] as const) {
    const ticket = await media.ticket(owner, {
      purpose,
      bytes: png.byteLength,
      type: 'image/png',
    });
    buckets.private.set(new URL(ticket.url).pathname.slice(1), png);
    await media.complete(owner, ticket.id);
    assets.push(ticket.id);
  }
  await run();
  const [avatarMediaId, bannerMediaId] = assets;
  const outsider = randomUUID();
  expect(
    await media.reserveProfile({
      ownerId: outsider,
      avatarMediaId,
      bannerMediaId,
    }),
  ).toBe(false);
  expect(
    await media.reserveProfile({
      ownerId: owner,
      avatarMediaId: bannerMediaId,
    }),
  ).toBe(false);
  expect(
    await media.reserveProfile({
      ownerId: owner,
      avatarMediaId,
      bannerMediaId,
    }),
  ).toBe(true);
  expect(
    await media.reserveProfile({
      ownerId: owner,
      avatarMediaId,
      bannerMediaId,
    }),
  ).toBe(true);
  const avatar = await media.asset(outsider, avatarMediaId!);
  expect(avatar.variants[0]?.url).toMatch(
    /^https:\/\/cdn\.example\/profiles\//u,
  );
  await run();
});

it('xử lý tuần tự và chỉ giữ bản WebP', async () => {
  const { media, owner, ticket, buckets, stores, run, failed } = fixture();
  const [left, right] = await Promise.all([ticket(), ticket()]);
  for (const { id, key } of [left, right]) {
    buckets.private.set(key, png);
    await media.complete(owner, id);
  }
  const get = stores.private.getObject;
  let notify: () => void = () => {};
  let release: () => void = () => {};
  const first = new Promise<void>((resolve) => {
    notify = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  stores.private.getObject = async (...args) => {
    notify();
    await gate;
    return get(...args);
  };
  const job = runMediaJob(media, failed);
  try {
    await first;
    expect(await runMediaJob(media, failed)).toBe(false);
  } finally {
    release();
  }
  await job;
  await run();
  expect(buckets.private.size).toBe(6);
  expect(
    [...buckets.private.keys()].every((key) => key.endsWith('.webp')),
  ).toBe(true);
  const ready = await media.asset(owner, left.id);
  expect(ready).toMatchObject({
    state: 'ready',
    scanStatus: 'skipped',
    blurhash: expect.any(String),
  });
  expect(ready.variants).toHaveLength(3);
  await expect(media.asset(randomUUID(), left.id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
});

it('ảnh bài tạm luôn riêng tư, không cấp URL vượt hạn và giữ bản bằng chứng riêng', async () => {
  const { media, owner, stores, upload, buckets, run } = fixture();
  const { id } = await upload();
  const target = randomUUID(),
    caseId = randomUUID();
  const expiresAt = new Date(Date.now() + 120_000).toISOString();
  expect(await media.reserve(owner, target, [id], 'post', expiresAt)).toBe(
    true,
  );
  const sign = vi.spyOn(stores.private, 'presignGet');
  await media.publish(randomUUID(), target, 'public', expiresAt, 1);
  expect((await media.asset(owner, id)).variants).toHaveLength(3);
  expect(
    sign.mock.calls.every(([, seconds]) => seconds > 0 && seconds <= 120),
  ).toBe(true);
  expect(buckets.public.size).toBe(0);
  await media.hold(caseId, target);
  await database.execute(
    sql`UPDATE media_assets SET expires_at = statement_timestamp() WHERE id = ${id}`,
  );
  await expect(media.asset(owner, id)).rejects.toMatchObject({
    code: 'p1.not_found',
  });
  await media.removeTarget(randomUUID(), target);
  await run();
  expect((await media.evidence(caseId))[0]?.variants).toHaveLength(3);
  await media.close(randomUUID(), caseId, false, new Date().toISOString());
  await run();
  expect(await media.evidence(caseId)).toEqual([]);
});

it('đếm tham chiếu, giữ bằng chứng khi xoá và xoá cache CDN', async () => {
  const { media, owner, buckets, upload, purge, run } = fixture();
  const { id, key } = await upload();
  expect(buckets.private.has(key)).toBe(false);
  const target = randomUUID();
  const caseId = randomUUID();
  expect(await media.reserve(randomUUID(), target, [id])).toBe(false);
  expect(await media.reserve(owner, target, [id])).toBe(true);
  expect(await media.reserve(owner, randomUUID(), [id])).toBe(false);
  await media.publish(randomUUID(), target, 'public', null, 2);
  expect((await media.asset(randomUUID(), id)).variants[0]?.url).toMatch(
    /^https:\/\/cdn.example\//u,
  );
  await media.hold(caseId, target);
  await media.removeTarget(randomUUID(), target);
  await run();
  expect(purge).toHaveBeenCalledOnce();
  expect(buckets.public.size).toBe(0);
  expect((await media.evidence(caseId))[0]?.variants).toHaveLength(3);
  expect(
    [...buckets.private.keys()].every((key) => key.startsWith('evidence/')),
  ).toBe(true);
  await media.close(randomUUID(), caseId, false, new Date().toISOString());
  await run();
  expect(buckets.private.size).toBe(0);
  expect(await media.evidence(caseId)).toEqual([]);
  const [asset] = await database.execute(
    sql`SELECT ref_count FROM media_assets WHERE id = ${id}`,
  );
  expect(asset?.ref_count).toBe(0);
});

it('xoá tài khoản lặp an toàn và từ chối cấp phiếu cho tài khoản đã xoá', async () => {
  const { media, owner, upload, buckets, run, ticket } = fixture();
  const { id } = await upload();
  const eventId = randomUUID();
  await media.erase(eventId, owner);
  await media.erase(eventId, owner);
  await database.execute(
    sql`UPDATE media_jobs SET available_at = now() WHERE asset_id = ${id}`,
  );
  await run();
  expect(buckets.private.size).toBe(0);
  await expect(ticket()).rejects.toMatchObject({ code: 'p1.not_found' });
  const [outbox] =
    await database.execute(sql`SELECT count(*)::int AS count FROM outbox
    WHERE envelope->'payload'->>'userId' = ${owner}`);
  expect(outbox?.count).toBe(1);
});
