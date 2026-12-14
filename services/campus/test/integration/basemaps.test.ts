import { expect, it } from 'vitest';
import { basemaps } from '../../src/infrastructure/basemaps.js';
import { fixture } from './fixture.js';

const bounds = { west: 105.77, south: 10.02, east: 105.8, north: 10.05 };

it('admin tạo, bật, tắt và xoá nền bản đồ; tiến trình nhận từng bản một', async () => {
  await using cleanup = new AsyncDisposableStack();
  const f = await fixture(cleanup);
  const body = { bounds, maxZoom: 15 };
  expect(
    (await f.request('POST', '/map/basemaps', f.student, body)).statusCode,
  ).toBe(403);
  expect(
    (await f.request('POST', '/map/basemaps', f.admin, { bounds, maxZoom: 16 }))
      .statusCode,
  ).toBe(400);
  const world = { west: -170, south: -80, east: 170, north: 80 };
  expect(
    (
      await f.request('POST', '/map/basemaps', f.admin, {
        bounds: world,
        maxZoom: 15,
      })
    ).statusCode,
  ).toBe(400);
  const created = await f.request('POST', '/map/basemaps', f.admin, body);
  expect(created.statusCode).toBe(200);
  const first = created.json();
  expect(first).toMatchObject({ status: 'queued', active: false, bounds });
  // Một trường chỉ có một bản đang chờ hoặc đang chạy.
  expect(
    (await f.request('POST', '/map/basemaps', f.admin, body)).statusCode,
  ).toBe(409);
  // Bản chưa xong thì chưa bật được.
  expect(
    (
      await f.request('PUT', '/map/basemap', f.admin, {
        buildId: first.id,
      })
    ).statusCode,
  ).toBe(404);

  const store = basemaps(f.db);
  const job = await store.claim(30);
  expect(job).toMatchObject({ id: first.id, schoolId: f.school, bounds });
  expect(await store.claim(30)).toBeUndefined();
  expect(
    (await f.request('DELETE', `/map/basemaps/${first.id}`, f.admin))
      .statusCode,
  ).toBe(409);
  const base = `https://cdn.example/basemap/${f.school}/${first.id}`;
  const done = {
    tileCount: 120,
    bytes: 4096,
    source: 'https://build.protomaps.com/20261213.pmtiles',
    tilesUrl: `${base}/tiles.pmtiles`,
    assetsUrl: base,
  };
  // Lượt chạy cũ (sai lease) không ghi đè được kết quả.
  expect(
    await store.finish({ ...job!, lease: crypto.randomUUID() }, done),
  ).toBe(false);
  expect(await store.finish(job!, done)).toBe(true);

  const listed = await f.request('GET', '/map/basemaps', f.admin);
  expect(listed.json()).toEqual([
    expect.objectContaining({ id: first.id, status: 'ready', ...done }),
  ]);
  expect(
    (await f.request('PUT', '/map/basemap', f.admin, { buildId: first.id }))
      .statusCode,
  ).toBe(200);
  const map = await f.request('GET', '/map', f.student);
  expect(map.json().basemap).toMatchObject({
    tilesUrl: done.tilesUrl,
    assetsUrl: base,
    maxZoom: 19,
  });
  expect(
    (await f.request('DELETE', `/map/basemaps/${first.id}`, f.admin))
      .statusCode,
  ).toBe(409);

  // Bản thứ hai lỗi: được dọn khi vượt số bản cần giữ.
  const second = (
    await f.request('POST', '/map/basemaps', f.admin, body)
  ).json();
  const failing = await store.claim(30);
  expect(failing?.id).toBe(second.id);
  expect(await store.finish(failing!, { failure: 'source_unavailable' })).toBe(
    true,
  );
  expect(await store.surplus(f.school, 0)).toEqual([second.id]);
  expect(await store.surplus(f.school, 1)).toEqual([]);

  expect(
    (await f.request('PUT', '/map/basemap', f.admin, { buildId: null }))
      .statusCode,
  ).toBe(200);
  expect((await f.request('GET', '/map', f.student)).json().basemap).toEqual({
    tilesUrl: '',
    assetsUrl: '',
    maxZoom: 19,
    focusZoom: 17,
  });
  expect(await store.surplus(f.school, 0)).not.toContain(first.id);
  expect((await f.request('GET', '/map/audit', f.student)).statusCode).toBe(
    403,
  );
  const { items } = (await f.request('GET', '/map/audit', f.admin)).json();
  expect(items).toContainEqual(
    expect.objectContaining({
      action: 'basemap.reset',
      actorId: f.admin,
      previousBuildId: first.id,
      buildId: null,
    }),
  );
  expect(
    (await f.request('PUT', '/map/basemap', f.admin, { buildId: first.id }))
      .statusCode,
  ).toBe(200);
  expect(
    (await f.request('GET', '/map', f.student)).json().basemap.tilesUrl,
  ).toBe(done.tilesUrl);
  expect(
    (await f.request('PUT', '/map/basemap', f.admin, { buildId: null }))
      .statusCode,
  ).toBe(200);
  expect(
    (await f.request('DELETE', `/map/basemaps/${first.id}`, f.admin))
      .statusCode,
  ).toBe(200);
  expect(f.purged).toEqual([`${f.school}/${first.id}`]);
  expect(
    (await f.request('GET', '/map/basemaps', f.admin)).json(),
  ).toMatchObject([{ id: second.id, status: 'failed' }]);
  // Trường khác không thấy bản dựng của trường này.
  expect(
    (
      await f.request(
        'DELETE',
        `/map/basemaps/${second.id}`,
        f.admin,
        undefined,
        f.otherSchool,
      )
    ).statusCode,
  ).toBe(404);
}, 120_000);
