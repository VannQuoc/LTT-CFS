import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { CommentStore } from '../src/modules/comments/application/comments.js';
import { registerCommentRoutes } from '../src/modules/comments/http/routes.js';
import { createCursorCodec } from '../src/modules/posts/http/cursor.js';

const actor = '01900000-0000-7000-8000-000000000011';
const postId = '01900000-0000-7000-8000-000000000021';
const otherPostId = '01900000-0000-7000-8000-000000000022';
const id = 'd6db6bd2-5d19-4b82-a123-092ae3028a14';
const position = {
  id: '01900000-0000-7000-8000-000000000031',
  createdAt: '2026-12-03T09:47:31.123Z',
};
const author = { id: actor, displayName: 'Tên riêng tư' };
const leaked = {
  id,
  postId,
  parentId: null,
  replyToId: null,
  body: 'Bình luận riêng tư',
  createdAt: '2026-12-03T09:00:00.000Z',
  anonymous: true,
  author,
  anonymousLabel: { kind: 'post_author' } as const,
  mine: true,
  removed: false,
  replyCount: 0,
};
const url = '/internal/v1/content/posts/' + postId + '/comments';
const replies = '/internal/v1/content/comments/' + id + '/replies';
const headers = {
  'x-service-token': 'service-gateway',
  authorization: 'Bearer ' + actor,
};
const cursors = createCursorCodec(Buffer.alloc(32, 1));

async function fixture() {
  let log = '';
  const store = {
    create: vi.fn<CommentStore['create']>().mockResolvedValue(leaked),
    list: vi.fn<CommentStore['list']>().mockResolvedValue({
      scopeId: postId,
      rows: [
        { comment: leaked, position },
        { comment: { ...leaked, removed: true }, position },
      ],
    }),
    edit: vi.fn<CommentStore['edit']>().mockResolvedValue(true),
    remove: vi.fn<CommentStore['remove']>().mockResolvedValue(true),
    moderate: vi.fn<CommentStore['moderate']>().mockResolvedValue(true),
  };
  const app = await createServiceApp(
    {
      routes(server) {
        registerCommentRoutes(server, {
          store,
          cursors,
          verifyService: async (token) =>
            token === 'service-gateway' ? 'gateway' : undefined,
          verifyAccess: async (token) =>
            token === actor ? { userId: actor } : undefined,
          limits: () => ({ maxBody: 20, pageSize: 2, maxPageSize: 3 }),
        });
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    createLogger('info', {
      write(message) {
        log += message;
      },
    }),
  );
  return { app, store, log: () => log };
}

it('che tác giả và dữ liệu hàng đã xoá, giữ kín vị trí cursor và dữ liệu trong log', async () => {
  const { app, store, log } = await fixture();
  try {
    const created = await app.server.inject({
      method: 'POST',
      url,
      headers,
      payload: { anonymous: false, body: ' 🐱 '.trim().repeat(20) },
    });
    expect(created.statusCode).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(created.json()).toEqual({ ...leaked, author: null });

    const page = await app.server.inject({ url, headers });
    expect(page.statusCode).toBe(200);
    expect(page.json()).toEqual({
      items: [
        { ...leaked, author: null },
        {
          ...leaked,
          removed: true,
          author: null,
          body: '',
          anonymousLabel: null,
          mine: false,
        },
      ],
      nextCursor: null,
    });

    const first = await app.server.inject({ url: url + '?limit=1', headers });
    const { nextCursor } = first.json<{ nextCursor: string }>();
    expect(first.statusCode).toBe(200);
    expect(cursors.decode(nextCursor, 'comments.v1:' + postId)).toEqual(
      position,
    );
    const next = await app.server.inject({
      url: url + '?cursor=' + nextCursor,
      headers,
    });
    expect(next.statusCode).toBe(200);
    expect(store.list).toHaveBeenLastCalledWith(
      actor,
      'comments',
      postId,
      position,
      3,
    );

    const output = created.body + page.body + first.body + next.body + log();
    for (const value of [
      actor,
      author.displayName,
      position.id,
      position.createdAt,
    ])
      expect(output).not.toContain(value);
    for (const value of [leaked.body, id, postId, headers['x-service-token']])
      expect(log()).not.toContain(value);
  } finally {
    await app.close();
  }
});

it('chặn tham số, giới hạn, con trỏ sai luồng và thân quá dài trước khi gọi store', async () => {
  const { app, store } = await fixture();
  const otherCursor = cursors.encode(position, 'comments.v1:' + otherPostId);
  const replyCursor = cursors.encode(position, 'replies.v1:' + id)!;
  const altered = (replyCursor[0] === 'A' ? 'B' : 'A') + replyCursor.slice(1);
  try {
    for (const path of [
      url + '?limit=4',
      url + '?cursor=garbage',
      url + '?cursor=' + otherCursor,
      replies + '?cursor=' + altered,
      replies + '?cursor=' + otherCursor,
      '/internal/v1/content/posts/sai/comments',
      '/internal/v1/content/comments/sai/replies',
    ]) {
      const response = await app.server.inject({ url: path, headers });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
    }
    for (const payload of [
      { body: '🐱'.repeat(21), anonymous: true },
      { body: 'Nội dung', anonymous: false, parentId: 'sai' },
    ]) {
      expect(
        (await app.server.inject({ method: 'POST', url, headers, payload }))
          .statusCode,
      ).toBe(400);
    }
    expect(
      (
        await app.server.inject({
          method: 'DELETE',
          url: '/internal/v1/content/comments/sai',
          headers,
        })
      ).statusCode,
    ).toBe(400);
    expect((await app.server.inject({ url })).statusCode).toBe(401);
    expect(
      (
        await app.server.inject({
          url,
          headers: { ...headers, authorization: 'Bearer sai' },
        })
      ).statusCode,
    ).toBe(401);
    expect(store.list).not.toHaveBeenCalled();
    expect(store.create).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
});

it('trả lỗi gọn khi bình luận không tồn tại hoặc store gặp lỗi', async () => {
  const { app, store, log } = await fixture();
  try {
    store.list
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error(leaked.body));
    expect((await app.server.inject({ url, headers })).statusCode).toBe(404);
    const unavailable = await app.server.inject({ url, headers });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toMatchObject({ code: 'p1.unavailable' });
    expect(unavailable.body + log()).not.toContain(leaked.body);
    store.create
      .mockResolvedValueOnce('invalid_request')
      .mockResolvedValueOnce('not_found');
    for (const status of [400, 404]) {
      expect(
        (
          await app.server.inject({
            method: 'POST',
            url,
            headers,
            payload: { body: 'Nội dung', anonymous: true },
          })
        ).statusCode,
      ).toBe(status);
    }
  } finally {
    await app.close();
  }
});

it('chuyển yêu cầu sửa bình luận cho kho dữ liệu của đúng người gọi', async () => {
  const { app, store } = await fixture();
  try {
    const response = await app.server.inject({
      method: 'PATCH',
      url: '/internal/v1/content/comments/' + leaked.id,
      headers,
      payload: { body: 'Sửa @handle' },
    });
    expect(response.statusCode).toBe(204);
    expect(store.edit).toHaveBeenCalledWith(actor, leaked.id, 'Sửa @handle');
  } finally {
    await app.close();
  }
});
