import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { campusContributionSubjects } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import { writeExportPart } from '@ltt/service-kit';
import {
  eraseUser,
  exportProjection,
} from '../../src/infrastructure/private-data.js';
import { fixture } from './fixture.js';

const cleanup = new AsyncDisposableStack();
let f: Awaited<ReturnType<typeof fixture>>;
beforeAll(async () => {
  f = await fixture(cleanup, true);
}, 120_000);
afterAll(() => cleanup.disposeAsync());

it('duyệt hoặc từ chối đóng góp và lọc quán theo địa lý, giá, điểm', async () => {
  const category = { name: 'Quán ăn', iconKey: 'food', colourToken: 'accent' };
  expect(
    (await f.request('POST', '/map/categories', f.mod, category)).statusCode,
  ).toBe(403);
  const cat = (
    await f.request('POST', '/map/categories', f.admin, category)
  ).json();
  const location = { lng: 105, lat: 10 };
  const request = {
    draft: {
      categoryId: cat.id,
      name: 'Quán gần',
      location,
      priceMin: 15,
      priceMax: 25,
      hours: 'Sáng',
      mediaIds: [],
    },
  };
  const submitted = (
    await f.request('POST', '/contributions', f.student, request)
  ).json();
  const rejected = (
    await f.request('POST', '/contributions', f.student, request)
  ).json();
  expect((await f.request('GET', '/contributions', f.student)).statusCode).toBe(
    403,
  );
  expect(
    (await f.request('GET', '/contributions', f.outsider)).statusCode,
  ).toBe(404);
  expect((await f.request('GET', '/contributions', f.mod)).json()).toHaveLength(
    2,
  );
  const decide = (id: string, outcome: string, user = f.mod) =>
    f.request('PUT', `/contributions/${id}/decision`, user, { outcome });
  expect((await decide(submitted.id, 'approved', f.student)).statusCode).toBe(
    403,
  );
  const published = (await decide(submitted.id, 'approved')).json();
  expect((await decide(submitted.id, 'approved')).json()).toEqual(published);
  expect((await decide(rejected.id, 'rejected')).json()).toMatchObject({
    status: 'rejected',
    placeId: null,
  });
  expect((await decide(rejected.id, 'approved')).statusCode).toBe(409);
  expect(
    (await f.request('GET', '/search/places?q=quan%20gan&limit=1')).json(),
  ).toEqual([{ id: published.placeId, name: 'Quán gần', categoryId: cat.id }]);
  expect(
    (await f.request('GET', '/search/places?q=quan', f.outsider)).statusCode,
  ).toBe(404);
  expect(
    (await f.request('GET', '/search/places?q=quan&limit=999')).statusCode,
  ).toBe(400);
  expect(
    (
      await f.request(
        'PUT',
        `/places/${published.placeId}/my-review`,
        f.classmate,
        { rating: 4, body: 'Tốt' },
      )
    ).statusCode,
  ).toBe(200);
  const guest = await f.guestPlace(f.school.toUpperCase(), published.placeId);
  expect(guest.statusCode).toBe(200);
  expect(guest.json()).toEqual({
    id: published.placeId,
    name: 'Quán gần',
    hours: 'Sáng',
    priceMin: 15,
    priceMax: 25,
    reviewCount: 1,
    rating: 4,
  });
  const search = (body: object) =>
    f.request('POST', '/places/search', f.student, body);
  const bounds = await search({
    bounds: { west: 104, south: 9, east: 106, north: 11 },
    minRating: 4,
    maxPrice: 20,
  });
  expect(bounds.json()).toMatchObject([{ id: published.placeId, rating: 4 }]);
  expect(bounds.headers.etag).toBeTruthy();
  expect(
    (
      await search({ near: { ...location, meters: 200 }, categoryId: cat.id })
    ).json(),
  ).toHaveLength(1);
  expect(
    (await search({ near: { lng: 105.123456, lat: 10, meters: 200 } })).json(),
  ).toEqual([]);
  expect(f.lines.join('')).not.toContain('105.123456');
  expect(
    await f.db.execute(
      sql`SELECT subject, envelope->'payload' AS payload FROM outbox ORDER BY id`,
    ),
  ).toEqual([
    {
      subject: campusContributionSubjects.approved,
      payload: {
        recipientId: f.student,
        contributionId: submitted.id,
        placeId: published.placeId,
      },
    },
    {
      subject: campusContributionSubjects.rejected,
      payload: {
        recipientId: f.student,
        contributionId: rejected.id,
        placeId: null,
      },
    },
  ]);
});

it('xuất riêng và xoá theo sự kiện có thể xử lý lại', async () => {
  const teacher = (
    await f.request('POST', '/teachers', f.admin, {
      name: 'Giáo viên',
      subject: 'Văn',
    })
  ).json();
  const teacherPath = `/teachers/${teacher.id}`;
  const review = (
    await f.request('PUT', `${teacherPath}/my-review`, f.student, {
      anonymous: true,
      body: 'Nội dung cần giữ',
      scores: { clarity: 4, support: 4, fairness: 5 },
    })
  ).json();
  const caseId = randomUUID();
  expect(
    (
      await f.evidence('', {
        caseId,
        targetType: 'teacher_review',
        targetId: review.id,
        reporterId: f.classmate,
        version: review.version,
      })
    ).json(),
  ).toMatchObject({ available: true });
  const list = (
    await f.request('POST', '/saved', f.student, { name: 'Riêng' })
  ).json();
  const pin = {
    type: 'pin',
    label: 'Ghim',
    note: 'Ghi chú',
    coordinates: { lat: 10, lng: 105 },
  };
  await f.request('POST', `/saved/${list.id}/items`, f.student, pin);
  const id = randomUUID();
  const event = {
    event_id: id,
    entity_id: id,
    version: 1,
    payload: {
      userId: f.student,
      campus: true,
      deadline: new Date(Date.now() + 60_000).toISOString(),
    },
  };
  const parts: unknown[] = [];
  const store = {
    async headObject() {
      return undefined;
    },
    async putStream(_key: string, stream: AsyncIterable<Uint8Array>) {
      const decoder = new TextDecoder();
      let body = '';
      for await (const chunk of stream)
        body += decoder.decode(chunk, { stream: true });
      parts.push(JSON.parse(body + decoder.decode()));
    },
    async deleteObject() {},
  };
  await writeExportPart(f.db, store, 'campus', exportProjection, event);
  await writeExportPart(f.db, store, 'campus', exportProjection, event);
  expect(parts).toHaveLength(1);
  expect(parts[0]).toMatchObject({
    items: [{ label: pin.label, note: pin.note }],
    teacherReviews: [{ id: review.id, is_anonymous: true }],
  });
  expect(JSON.stringify(parts[0])).not.toContain(f.student);
  const erased = {
    event_id: randomUUID(),
    entity_id: f.student,
    version: 1,
    payload: { userId: f.student },
  };
  await eraseUser(f.db, erased);
  await eraseUser(f.db, erased);
  expect(await f.db.execute(exportProjection(f.student).items)).toEqual([]);
  expect(
    await f.db.execute(exportProjection(f.student).teacherReviews),
  ).toEqual([]);
  expect(
    (await f.request('GET', teacherPath, f.classmate)).json(),
  ).toMatchObject({ reviewCount: 0, reviews: [] });
  expect((await f.evidence('/evidence', { caseId })).json()).toMatchObject({
    evidence: { body: 'Nội dung cần giữ', anonymous: true, state: 'removed' },
  });
  expect((await f.request('GET', `/saved/${list.id}`)).statusCode).toBe(404);
  expect(
    (await f.request('POST', '/saved', f.student, { name: 'Tạo lại' }))
      .statusCode,
  ).toBe(401);
  expect(
    await f.db.execute(
      sql`SELECT id FROM outbox WHERE subject = 'campus.user.erasure.completed.v1'`,
    ),
  ).toHaveLength(1);
});
