import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { sql } from '@ltt/db-kit';
import {
  eraseTimetableContributions,
  exportProjection,
} from '../../src/infrastructure/private-data.js';
import { fixture } from './fixture.js';

it('gửi bản Excel hợp lệ vào hàng chờ, bác mẫu sai và giữ cờ có bản gốc', async () => {
  await using cleanup = new AsyncDisposableStack();
  const f = await fixture(cleanup);
  for (const [name, status] of [
    ['template', 400],
    ['valid', 200],
  ] as const) {
    const file = await readFile(
      new URL(`../fixtures/timetable-${name}.xlsx`, import.meta.url),
    );
    const result = await f.request(
      'POST',
      `/timetable/classes/${f.classroom}/contributions`,
      f.student,
      {
        effectiveFrom: '2026-12-21',
        xlsx: file.toString('base64'),
      },
    );
    expect(result.statusCode).toBe(status);
    if (status === 200)
      expect(result.json()).toMatchObject({
        hasOriginal: true,
        status: 'pending',
        lessons: [{ subject: 'Toán' }, { subject: 'Văn' }],
      });
  }
});

it('nhập CSV mẫu, từ chối sai cột, duyệt hoặc bác và chọn phiên bản theo ngày', async () => {
  await using cleanup = new AsyncDisposableStack();
  const f = await fixture(cleanup);
  const path = `/timetable/classes/${f.classroom}`;
  const csv =
    'Thứ,Tiết,Môn,Bắt đầu,Kết thúc,Phòng\r\n1,1,"Toán",07:00,07:45,A1\r\n';
  const invalid = await f.request('POST', path + '/contributions', f.student, {
    csv: csv.replace('Môn', 'Tên'),
    effectiveFrom: '2026-12-01',
  });
  expect(invalid.statusCode).toBe(400);
  const valid = await f.request('POST', path + '/contributions', f.student, {
    csv,
    effectiveFrom: '2026-12-01',
  });
  expect(valid.statusCode).toBe(200);
  const id = valid.json().id;
  expect((await f.request('GET', path, f.classmate)).statusCode).toBe(404);
  expect(
    (
      await f.request(
        'POST',
        `/timetable/contributions/${id}/decision`,
        f.student,
        { decision: 'approved' },
      )
    ).statusCode,
  ).toBe(403);
  expect(
    (
      await f.request(
        'POST',
        `/timetable/contributions/${id}/decision`,
        f.mod,
        { decision: 'approved' },
      )
    ).statusCode,
  ).toBe(200);
  const newer = await f.request('POST', path + '/contributions', f.student, {
    csv: csv.replace('Toán', 'Văn'),
    effectiveFrom: '2026-12-15',
  });
  await f.request(
    'POST',
    `/timetable/contributions/${newer.json().id}/decision`,
    f.admin,
    { decision: 'approved' },
  );
  expect(
    (await f.request('GET', path + '?date=2026-12-14')).json().today[0].subject,
  ).toBe('Toán');
  expect(
    (await f.request('GET', '/timetable/me?date=2026-12-21')).json().items[0]
      .today[0].subject,
  ).toBe('Văn');
  const rejected = await f.request('POST', path + '/contributions', f.student, {
    csv,
    effectiveFrom: '2027-01-01',
  });
  expect(
    (
      await f.request(
        'POST',
        `/timetable/contributions/${rejected.json().id}/decision`,
        f.admin,
        { decision: 'rejected' },
      )
    ).json().status,
  ).toBe('rejected');
  expect(
    (await f.db.execute(exportProjection(f.student).timetableContributions))
      .length,
  ).toBe(3);
  expect(
    (
      await f.db.execute(
        sql`SELECT envelope->'payload' AS payload FROM outbox WHERE subject = 'campus.timetable.published.v1'`,
      )
    ).length,
  ).toBe(2);
  expect(
    (await f.request('GET', `/timetable/versions/${id}/original`)).json().url,
  ).toMatch(/^https:/);
  await f.db.transaction((tx) => eraseTimetableContributions(tx, f.student));
  expect(
    await f.db.execute(exportProjection(f.student).timetableContributions),
  ).toHaveLength(0);
  expect(
    await f.db.execute(
      sql`SELECT status, has_original FROM timetable_contributions`,
    ),
  ).toEqual([
    { status: 'approved', has_original: false },
    { status: 'approved', has_original: false },
  ]);
});

it('đăng tin đại diện trường, duyệt tin thu thập và phân quyền trạng thái nguồn', async () => {
  await using cleanup = new AsyncDisposableStack();
  const f = await fixture(cleanup);
  const body = {
    accountId: randomUUID(),
    title: 'Lịch thi',
    summary: 'Thông báo tuần này',
  };
  expect(
    (await f.request('POST', '/news/official', f.student, body)).statusCode,
  ).toBe(403);
  expect(
    (await f.request('POST', '/news/official', f.admin, body)).statusCode,
  ).toBe(200);
  const id = randomUUID();
  await f.db
    .execute(sql`INSERT INTO school_news (id,school_id,source,title,summary,published_at,status)
    VALUES (${id},${f.school},'test','Tin thu thập','Tóm tắt',now(),'pending')`);
  expect((await f.request('GET', '/news')).json().items).toHaveLength(1);
  expect((await f.request('GET', '/news/public')).statusCode).toBe(404);
  expect((await f.request('GET', '/news/health', f.student)).statusCode).toBe(
    403,
  );
  expect(
    (
      await f.request('POST', '/news/review/' + id, f.mod, {
        decision: 'published',
      })
    ).statusCode,
  ).toBe(200);
  expect((await f.request('GET', '/news')).json().items).toHaveLength(2);
});

it('kích hoạt và quay lại PMTiles theo trường, lưu audit người thao tác', async () => {
  await using cleanup = new AsyncDisposableStack();
  const f = await fixture(cleanup);
  const options = {
    assetsUrl: 'https://cdn.example/assets',
    maxZoom: 16,
    focusZoom: 14,
  };
  expect(
    (
      await f.request('POST', '/map/basemaps/uploads', f.student, {
        bytes: 500,
      })
    ).statusCode,
  ).toBe(403);
  const ids = [randomUUID(), randomUUID()];
  for (const id of ids) {
    expect(
      (
        await f.request(
          'POST',
          `/map/basemaps/uploads/${id}/complete`,
          f.admin,
          options,
        )
      ).statusCode,
    ).toBe(200);
    expect(
      (await f.request('PUT', `/map/basemaps/${id}/active`, f.admin)).json()
        .active,
    ).toBe(true);
  }
  await f.request('PUT', `/map/basemaps/${ids[0]}/active`, f.admin);
  expect(
    (await f.request('GET', '/map/basemaps', f.admin))
      .json()
      .items.find((row: { active: boolean }) => row.active).id,
  ).toBe(ids[0]);
  expect(
    (await f.request('GET', '/map/audit', f.admin)).json().items,
  ).toHaveLength(5);
});
