import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { PostStore } from '../src/modules/posts/application/posts.js';
import { registerPostRoutes } from '../src/modules/posts/http/routes.js';

const owner = '01900000-0000-7000-8000-000000000011';
const admin = '01900000-0000-7000-8000-000000000012';
const id = '01900000-0000-7000-8000-000000000021';
const publicId = 'd6db6bd2-5d19-4b82-a123-092ae3028a14';
const author = { id: owner, displayName: 'Tác giả riêng tư' };
const anonymous = {
  id,
  body: 'Bài ẩn danh',
  createdAt: '2026-12-03T09:00:00.000Z',
  anonymous: true,
  author,
  status: 'visible',
} as const;

async function fixture(confessionsEnabled = () => true) {
  let log = '';
  const store: PostStore = {
    create: vi.fn(async (_actor, draft) => ({
      ...anonymous,
      ...draft,
      mine: true,
    })),
    list: vi.fn(async (actor) => [
      {
        post: { ...anonymous, mine: actor === owner },
        position: { id, createdAt: '2026-12-03T09:47:31.123Z' },
      },
    ]),
    remove: vi.fn(async (actor) => actor === owner),
    moderate: vi.fn(async () => true),
    counts: vi.fn(async () => ({ posts: 1, postsToday: 1, hiddenPosts: 0 })),
  };
  const app = await createServiceApp(
    {
      routes(server) {
        registerPostRoutes(server, {
          store,
          confessionsEnabled,
          verifyService: async (token) =>
            token === 'service-gateway' ? 'gateway' : undefined,
          verifyAccess: async (token) =>
            token === owner || token === admin ? { userId: token } : undefined,
          limits: () => ({ maxBody: 20, pageSize: 2, maxPageSize: 3 }),
        });
      },
      async initialize() {},
      isReady: async () => true,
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

const headers = (actor: string) => ({
  'x-service-token': 'service-gateway',
  authorization: 'Bearer ' + actor,
});

it('che tác giả ở màn tạo, feed và quản trị ngay cả khi adapter trả nhầm tác giả', async () => {
  const { app, store, log } = await fixture();
  try {
    const create = await app.server.inject({
      method: 'POST',
      url: '/internal/v1/content/posts',
      headers: headers(owner),
      payload: { body: ' Bài ẩn danh ', anonymous: true },
    });
    expect(create.statusCode).toBe(201);
    expect(store.create).toHaveBeenCalledWith(
      owner,
      { body: anonymous.body, anonymous: true },
      null,
    );
    const expected = {
      id,
      body: anonymous.body,
      createdAt: anonymous.createdAt,
      anonymous: true,
      author: null,
      mine: true,
    };
    expect(create.json()).toEqual(expected);

    const feed = await app.server.inject({
      url: '/internal/v1/content/feed',
      headers: headers(owner),
    });
    expect(feed.statusCode).toBe(200);
    expect(feed.json()).toEqual({ items: [expected], nextCursor: null });

    const list = await app.server.inject({
      url: '/internal/v1/admin/posts',
      headers: headers(admin),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({
      items: [{ ...expected, mine: false, status: 'visible' }],
      nextCursor: null,
    });
    const output = [create.body, feed.body, list.body, log()].join(' ');
    expect(output).not.toContain(owner);
    expect(log()).not.toContain(author.displayName);
    expect(output).not.toContain(author.displayName);
  } finally {
    await app.close();
  }
});

it('chặn bên gọi lạ, xoá của người khác và vượt giới hạn config', async () => {
  const { app, store } = await fixture();
  try {
    const denied = await app.server.inject({
      url: '/internal/v1/content/feed',
    });
    expect(denied.statusCode).toBe(401);
    const tooMany = await app.server.inject({
      url: '/internal/v1/content/feed?limit=4',
      headers: headers(owner),
    });
    expect(tooMany.statusCode).toBe(400);
    const tooLong = await app.server.inject({
      method: 'POST',
      url: '/internal/v1/content/posts',
      headers: headers(owner),
      payload: { body: 'a'.repeat(21), anonymous: true },
    });
    expect(tooLong.statusCode).toBe(400);
    expect(store.create).not.toHaveBeenCalled();
    expect(store.list).not.toHaveBeenCalled();
    for (const postId of [id, publicId]) {
      for (const [actor, statusCode] of [
        [admin, 404],
        [owner, 204],
      ] as const) {
        const deletePost = await app.server.inject({
          method: 'DELETE',
          url: '/internal/v1/content/posts/' + postId,
          headers: headers(actor),
        });
        expect(deletePost.statusCode).toBe(statusCode);
        expect(store.remove).toHaveBeenLastCalledWith(actor, postId);
      }
    }
    const invalid = await app.server.inject({
      method: 'DELETE',
      url: '/internal/v1/content/posts/khong-phai-uuid',
      headers: headers(owner),
    });
    expect(invalid.statusCode).toBe(400);
    expect(store.remove).toHaveBeenCalledTimes(4);
  } finally {
    await app.close();
  }
});

it('chặn tạo confession qua cờ tính năng và vẫn tạo được bài công khai', async () => {
  const { app, store } = await fixture(() => false);
  try {
    const request = {
      method: 'POST',
      url: '/internal/v1/content/posts',
      headers: headers(owner),
    } as const;
    const secret = await app.server.inject({
      ...request,
      payload: { body: 'Riêng tư', anonymous: true },
    });
    expect(secret.statusCode).toBe(403);
    expect(secret.json()).toMatchObject({ code: 'p1.forbidden' });
    expect(store.create).not.toHaveBeenCalled();

    const named = await app.server.inject({
      ...request,
      payload: {
        body: 'Công khai',
        anonymous: false,
        displayName: author.displayName,
      },
    });
    expect(named.statusCode).toBe(201);
    expect(named.json()).toMatchObject({ id, anonymous: false, author });
    expect(store.create).toHaveBeenCalledOnce();
  } finally {
    await app.close();
  }
});
