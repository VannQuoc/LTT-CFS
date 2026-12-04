import { expect, it } from 'vitest';
import {
  adminPostItem,
  commentItem,
  commentParams,
  newComment,
  postItem,
  postParams,
  reactionQuery,
  reactionSummaries,
  reactionSummary,
  setReaction,
} from '../src/index.js';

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

it('kiểm loại cảm xúc, tổng và cảm xúc của người đang đọc', () => {
  const item = {
    target: 'post',
    id: v7,
    counts: { like: 2 },
    total: 2,
    mine: 'like',
  };
  const empty = { target: 'comment', id: v4, counts: {}, total: 0, mine: null };
  expect(reactionSummaries.parse({ items: [item, empty] })).toEqual({
    items: [item, empty],
  });
  for (const invalid of [
    { ...item, total: 1 },
    { ...item, mine: 'love' },
    { ...item, counts: { like: 0 }, total: 0, mine: null },
    { ...item, counts: { LIKE: 2 }, mine: null },
    { ...item, userId: author.id },
  ])
    expect(reactionSummary.safeParse(invalid).success).toBe(false);
  expect(setReaction.parse({ kind: 'thumbs_up' })).toEqual({
    kind: 'thumbs_up',
  });
  for (const kind of ['Like', 'like2', '', 'like-love', 'a'.repeat(33)])
    expect(setReaction.safeParse({ kind }).success).toBe(false);
});

it('tách danh sách ID cảm xúc và từ chối danh sách trống, hỏng hoặc trùng', () => {
  expect(reactionQuery.parse({ posts: `${v7},${v4}`, comments: v4 })).toEqual({
    posts: [v7, v4],
    comments: [v4],
  });
  const ids = Array.from(
    { length: 101 },
    (_, i) => v7.slice(0, -3) + String(i).padStart(3, '0'),
  );
  expect(
    reactionQuery.parse({ posts: ids.slice(0, 100).join(',') }).posts,
  ).toHaveLength(100);
  for (const input of [
    {},
    { posts: '' },
    { posts: `${v7},${v7}` },
    { comments: `${v4},${v4.toUpperCase()}` },
    { posts: `${v7},,${v4}` },
    { comments: `${v4},` },
    { posts: 'sai' },
    { posts: ids.join(',') },
  ])
    expect(reactionQuery.safeParse(input).success).toBe(false);
});

it('kiểm phiên bản ID và danh tính của bình luận đang hiển thị hoặc đã xoá', () => {
  const common = {
    ...fields,
    postId: v7,
    parentId: null,
    replyToId: null,
    removed: false,
    replyCount: 0,
  };
  const named = {
    ...common,
    id: v7,
    anonymous: false,
    author,
    anonymousLabel: null,
  };
  const secret = {
    ...common,
    id: v4,
    anonymous: true,
    author: null,
    anonymousLabel: { kind: 'alias', number: 1 },
  };
  const removed = {
    ...named,
    removed: true,
    author: null,
    body: '',
    mine: false,
  };
  const removedSecret = { ...removed, id: v4, anonymous: true };
  for (const item of [
    named,
    secret,
    removed,
    removedSecret,
    { ...secret, anonymousLabel: { kind: 'post_author' } },
  ])
    expect(commentItem.parse(item)).toEqual(item);
  for (const item of [
    { ...named, id: v4 },
    { ...named, author: null },
    { ...named, anonymousLabel: secret.anonymousLabel },
    { ...secret, id: v7 },
    { ...secret, author },
    { ...secret, anonymousLabel: null },
    { ...removed, id: v4 },
    { ...removedSecret, id: v7 },
    { ...removed, body: 'Đã xoá' },
    { ...removed, author },
    { ...removedSecret, anonymousLabel: secret.anonymousLabel },
    { ...removed, mine: true },
  ])
    expect(commentItem.safeParse(item).success).toBe(false);
});

it('nhận ID bình luận v4/v7 và cắt khoảng trắng khi tạo', () => {
  for (const id of [v4, v7])
    expect(commentParams.parse({ id })).toEqual({ id });
  expect(commentParams.safeParse({ id: 'sai' }).success).toBe(false);
  expect(
    newComment.parse({ body: ' Có nội dung ', anonymous: true, parentId: v4 }),
  ).toEqual({ body: 'Có nội dung', anonymous: true, parentId: v4 });
  expect(newComment.safeParse({ body: '   ', anonymous: false }).success).toBe(
    false,
  );
  expect(
    newComment.safeParse({
      body: 'Nội dung',
      anonymous: false,
      displayName: 'Giả mạo',
    }).success,
  ).toBe(false);
});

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
