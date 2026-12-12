import { randomUUID } from 'node:crypto';
import { expect, beforeAll, it } from 'vitest';
import { sql } from '@ltt/db-kit';
import { exportProjection } from '../../src/infrastructure/private-data.js';
import { closeHold } from '../../src/infrastructure/evidence.js';
import { fixture } from './fixture.js';

let f: Awaited<ReturnType<typeof fixture>>;
beforeAll(async () => {
  const cleanup = new AsyncDisposableStack();
  try {
    f = await fixture(cleanup);
    return () => cleanup.disposeAsync();
  } catch (error) {
    await cleanup.disposeAsync();
    throw error;
  }
}, 120_000);

it('chỉ trả tên cho đánh giá chủ động công khai', async () => {
  await using cleanup = new AsyncDisposableStack();
  const local = await fixture(cleanup);
  const draft = { name: 'Giáo viên mới', subject: 'Sử' };
  const created = await local.request('POST', '/teachers', local.admin, draft);
  expect(created.statusCode).toBe(200);
  const { id } = created.json();
  const path = '/teachers/' + id;
  const scores = { clarity: 3, support: 4, fairness: 5 };
  const anonymous = await local.request(
    'PUT',
    path + '/my-review',
    local.student,
    {
      scores,
      body: 'Ẩn danh',
    },
  );
  expect(anonymous.json()).toMatchObject({ anonymous: true, mine: true });
  const named = await local.request(
    'PUT',
    path + '/my-review',
    local.classmate,
    {
      anonymous: false,
      scores,
      body: 'Có tên',
    },
  );
  expect(named.json()).toMatchObject({
    mine: true,
    reviewerDisplayName: 'Tên công khai',
  });
  expect(named.json()).not.toHaveProperty('authorId');
  const detail = (await local.request('GET', path, local.student)).json();
  expect(detail.reviews).toContainEqual(
    expect.objectContaining({
      id: named.json().id,
      mine: false,
      reviewerDisplayName: 'Tên công khai',
    }),
  );
  expect(
    detail.reviews.find(
      (review: { id: string }) => review.id === anonymous.json().id,
    ),
  ).not.toHaveProperty('reviewerDisplayName');
  expect(detail.myReview).not.toHaveProperty('authorId');
});

it('phân quyền theo trường và giữ một đánh giá ẩn danh có ID công khai khi sửa', async () => {
  const draft = { name: 'Nguyễn Văn An', subject: 'Toán' };
  expect(
    (await f.request('POST', '/teachers', f.student, draft)).statusCode,
  ).toBe(403);
  expect((await f.request('POST', '/teachers', f.mod, draft)).statusCode).toBe(
    403,
  );
  const teacher = (await f.request('POST', '/teachers', f.admin, draft)).json();
  expect((await f.request('GET', '/teachers', f.outsider)).statusCode).toBe(
    404,
  );
  expect(
    (
      await f.request(
        'GET',
        '/teachers/' + teacher.id,
        f.student,
        undefined,
        f.otherSchool,
      )
    ).statusCode,
  ).toBe(404);
  const path = `/teachers/${teacher.id}/my-review`;
  const body = {
    anonymous: true,
    scores: { clarity: 3, support: 4, fairness: 5 },
    body: 'Đánh giá ẩn danh',
  };
  const write = await f.request('PUT', path, f.student, body);
  expect(write.statusCode, write.body).toBe(200);
  const first = write.json();
  expect(first).toMatchObject({ mine: true, anonymous: true });
  expect(first).not.toHaveProperty('reviewerDisplayName');
  expect(first.id).toMatch(
    /^[0-9a-f-]+-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
  expect(first.publishedAt).toMatch(/:00:00\.000Z$/u);
  const report = {
    targetType: 'teacher_review',
    targetId: first.id,
    reporterId: f.classmate,
  };
  const caseId = randomUUID();
  const version = (await f.evidence('/version', report)).json();
  expect(version.item.canonicalId).toBe(first.id);
  expect(
    (
      await f.evidence('', { ...report, caseId, version: first.version })
    ).json(),
  ).toMatchObject({ available: true });
  const second = (
    await f.request('PUT', path, f.student, {
      ...body,
      scores: { ...body.scores, clarity: 5 },
      body: 'Nội dung đã sửa',
    })
  ).json();
  expect(second).toMatchObject({ id: first.id, version: 2, anonymous: true });
  expect(
    (await f.request('PUT', path, f.student, { ...body, anonymous: false }))
      .statusCode,
  ).toBe(409);
  const detail = (
    await f.request('GET', '/teachers/' + teacher.id, f.classmate)
  ).json();
  expect(detail).toMatchObject({
    reviewCount: 1,
    averages: { clarity: 5 },
    myReview: null,
  });
  expect(detail.reviews).toHaveLength(1);
  expect(detail.reviews[0]).toMatchObject({ id: first.id, mine: false });
  expect(detail.reviews[0]).not.toHaveProperty('reviewerDisplayName');
  expect(JSON.stringify(detail)).not.toContain(f.student);
  const held = (await f.evidence('/evidence', { caseId })).json();
  expect(held).toMatchObject({
    evidence: { body: body.body, version: 1, anonymous: true },
  });
  expect(JSON.stringify(held)).not.toContain(f.student);
  expect(await f.db.execute(sql`SELECT 1 FROM outbox`)).toEqual([]);
  expect(f.lines.join('')).not.toContain(body.body);
  expect(
    await f.db.execute(exportProjection(f.classmate).teacherReviews),
  ).toEqual([]);
  expect(
    await f.db.execute(exportProjection(f.student).teacherReviews),
  ).toMatchObject([{ id: first.id, is_anonymous: true }]);
  const event = {
    event_id: randomUUID(),
    entity_id: caseId,
    version: 1,
    payload: {
      targetType: 'teacher_review',
      targetId: first.id,
      caseId,
      outcome: 'no_violation',
      closedAt: new Date().toISOString(),
    },
  };
  await closeHold(f.db, event);
  await closeHold(f.db, event);
  expect((await f.evidence('/evidence', { caseId })).json()).toEqual({
    evidence: null,
  });
});

it('trả 404 khi người khác đọc hoặc sửa danh sách và ghim riêng', async () => {
  const list = (
    await f.request('POST', '/saved', f.student, { name: 'Danh sách riêng' })
  ).json();
  const path = `/saved/${list.id}`;
  const pin = {
    type: 'pin',
    label: 'Ghim riêng',
    coordinates: { lat: 10, lng: 105 },
    note: 'Ghi chú riêng',
  };
  const item = (
    await f.request('POST', `${path}/items`, f.student, pin)
  ).json();
  expect((await f.request('GET', path, f.admin)).statusCode).toBe(404);
  expect(
    (await f.request('PUT', `${path}/items/${item.id}`, f.classmate, pin))
      .statusCode,
  ).toBe(404);
  expect((await f.request('DELETE', path, f.classmate)).statusCode).toBe(404);
  expect((await f.request('GET', path)).json().items).toMatchObject([pin]);
  expect(await f.db.execute(exportProjection(f.classmate).items)).toEqual([]);
});
