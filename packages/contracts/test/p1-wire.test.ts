import { expect, it } from 'vitest';
import { adminPostItem, postItem, postParams } from '../src/index.js';

const v4 = 'd6db6bd2-5d19-4b82-a123-092ae3028a14';
const v7 = '01900000-0000-7000-8000-000000000021';
const author = {
  id: '01900000-0000-7000-8000-000000000011',
  displayName: 'Tác giả',
};
const fields = {
  body: 'Nội dung',
  createdAt: '2026-12-03T09:00:00.000Z',
  mine: true,
};

it.each([v4, v7])('chấp nhận ID %s cho tham số và cả hai loại bài', (id) => {
  expect(postParams.parse({ id })).toEqual({ id });
  for (const item of [
    { ...fields, id, anonymous: true, author: null },
    { ...fields, id, anonymous: false, author },
  ]) {
    expect(postItem.parse(item)).toEqual(item);
    const adminItem = { ...item, status: 'visible' };
    expect(adminPostItem.parse(adminItem)).toEqual(adminItem);
  }
});

it('từ chối ID sai và tiếp tục kiểm tra tác giả ở cả hai dạng UUID', () => {
  const id = 'khong-phai-uuid';
  expect(postParams.safeParse({ id }).success).toBe(false);
  const invalidItems = [
    { ...fields, id, anonymous: true, author: null },
    { ...fields, id, anonymous: false, author },
    ...[v4, v7].flatMap((validId) => [
      { ...fields, id: validId, anonymous: true, author },
      { ...fields, id: validId, anonymous: false, author: null },
    ]),
  ];
  for (const item of invalidItems) {
    expect(postItem.safeParse(item).success).toBe(false);
    expect(
      adminPostItem.safeParse({ ...item, status: 'visible' }).success,
    ).toBe(false);
  }
});
