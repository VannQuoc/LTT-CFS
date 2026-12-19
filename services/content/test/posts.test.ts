import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { communityRoutes, permissionBit } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import type { ManagerLookup } from '../src/modules/posts/infrastructure/community.js';
import type { PostStore } from '../src/modules/posts/application/posts.js';
import { createCursorCodec } from '../src/modules/posts/http/cursor.js';
import { registerPostRoutes } from '../src/modules/posts/http/routes.js';
import { createPostAudienceClient } from '../src/modules/posts/infrastructure/audience.js';

const owner = '01900000-0000-7000-8000-000000000011';
const admin = '01900000-0000-7000-8000-000000000012';
const id = '01900000-0000-7000-8000-000000000021';
const publicId = 'd6db6bd2-5d19-4b82-a123-092ae3028a14';
const author = { id: owner, displayName: 'Tác giả riêng tư' };
const cursors = createCursorCodec(Buffer.alloc(32, 1));
const position = { id, createdAt: '2026-12-03T09:47:31.123Z' };
const anonymous = {
  id: publicId,
  body: 'Bài ẩn danh',
  createdAt: '2026-12-03T09:00:00.000Z',
  anonymous: true,
  author,
  status: 'visible',
} as const;

async function fixture(
  confessionsEnabled = () => true,
  managerLookup?: ManagerLookup,
) {
  let log = '';
  const store: PostStore = {
    create: vi.fn(async (_actor, draft, displayName, accountId) => ({
      ...anonymous,
      ...draft,
      id: draft.anonymous ? publicId : id,
      author:
        accountId && displayName ? { id: accountId, displayName } : author,
      mine: !accountId,
    })),
    list: vi.fn(async (actor) => [
      {
        post: { ...anonymous, mine: actor === owner },
        position,
      },
    ]),
    listFollowing: vi.fn(async () => []),
    edit: vi.fn(async () => true),
    remove: vi.fn(async (actor) => actor === owner),
    moderate: vi.fn(async () => true),
    counts: vi.fn(async () => ({ posts: 1, postsToday: 1, hiddenPosts: 0 })),
  };
  const app = await createServiceApp(
    {
      routes(server) {
        registerPostRoutes(server, {
          store,
          cursors,
          confessionsEnabled,
          ...(managerLookup && { managerLookup }),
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

const organisation = '01900000-0000-7000-8000-000000000032';

it('Content kiểm lại vai trò khi ghi và lấy tên hiển thị từ Community', async () => {
  const lookup = vi.fn<ManagerLookup>();
  const { app, store } = await fixture(() => true, lookup);
  const hdr = { ...headers(owner), 'x-acting-account-id': organisation };
  const post = (anonymous: boolean) =>
    app.server.inject({
      method: 'POST',
      url: '/internal/v1/content/posts',
      headers: hdr,
      payload: { anonymous, body: 'Nội dung', displayName: 'Tên giả' },
    });
  const update = (method: 'PATCH' | 'DELETE') =>
    app.server.inject({
      method,
      url:
        '/internal/v1/content/posts/' +
        id +
        (method === 'DELETE' ? '/acting-account' : ''),
      headers: hdr,
      ...(method === 'PATCH' && { payload: { body: 'Nội dung mới' } }),
    });
  try {
    expect((await post(true)).statusCode).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
    lookup.mockResolvedValue(null);
    for (const res of [
      await post(false),
      await update('PATCH'),
      await update('DELETE'),
    ])
      expect(res.json()).toMatchObject({
        status: 403,
        code: 'gateway.act_as_forbidden',
      });
    expect(store.create).not.toHaveBeenCalled();
    expect(store.edit).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();

    for (const role of ['owner', 'admin', 'editor'] as const) {
      lookup.mockResolvedValue({ role, displayName: 'Trang trường' });
      expect((await post(false)).json()).toMatchObject({
        author: { id: organisation, displayName: 'Trang trường' },
      });
      expect((await update('PATCH')).statusCode).toBe(204);
      expect(store.edit).toHaveBeenLastCalledWith(owner, id, 'Nội dung mới', {
        accountId: organisation,
        ownOnly: role === 'editor',
      });
      expect((await update('DELETE')).statusCode).toBe(204);
      expect(store.remove).toHaveBeenLastCalledWith(owner, id, {
        accountId: organisation,
        ownOnly: role === 'editor',
      });
    }
  } finally {
    await app.close();
  }
});

const headers = (actor: string) => ({
  'x-service-token': 'service-gateway',
  authorization: 'Bearer ' + actor,
});

it('feed theo dõi dùng nhánh riêng và không nhận con trỏ của feed thường', async () => {
  const { app, store } = await fixture();
  try {
    const response = await app.server.inject({
      url: '/internal/v1/content/feed?scope=following',
      headers: headers(owner),
    });
    expect(response.statusCode).toBe(200);
    expect(store.listFollowing).toHaveBeenCalledOnce();
    expect(store.list).not.toHaveBeenCalled();
    vi.mocked(store.list).mockResolvedValueOnce([
      { post: { ...anonymous, mine: true }, position },
      {
        post: { ...anonymous, mine: true },
        position: { ...position, id: owner },
      },
    ]);
    const regular = await app.server.inject({
      url: '/internal/v1/content/feed?limit=1',
      headers: headers(owner),
    });
    const cursor = (regular.json() as { nextCursor: string }).nextCursor;
    expect(cursor).toBeTypeOf('string');
    expect(
      (
        await app.server.inject({
          url:
            '/internal/v1/content/feed?scope=following&limit=1&cursor=' +
            cursor,
          headers: headers(owner),
        })
      ).statusCode,
    ).toBe(400);
  } finally {
    await app.close();
  }
});

it('đọc trang tiếp theo của feed bằng con trỏ do HTTP trả về', async () => {
  const { app, store } = await fixture();
  const older = {
    id: '01900000-0000-7000-8000-000000000020',
    createdAt: '2026-12-03T09:46:00.000Z',
  };
  const first = { post: { ...anonymous, mine: true }, position };
  const second = {
    post: { ...first.post, id: older.id, anonymous: false },
    position: older,
  };
  vi.mocked(store.list).mockResolvedValueOnce([first, second]);
  vi.mocked(store.list).mockResolvedValueOnce([second]);
  const request = {
    url: '/internal/v1/content/feed?limit=1',
    headers: headers(owner),
  };
  try {
    const page1 = await app.server.inject(request);
    expect(page1.statusCode).toBe(200);
    const cursor = (page1.json() as { nextCursor: string }).nextCursor;
    expect(cursor).toMatch(/^[A-Za-z0-9_-]{70}$/u);
    expect(page1.json()).toMatchObject({ items: [{ id: publicId }] });
    expect(store.list).toHaveBeenNthCalledWith(
      1,
      owner,
      undefined,
      2,
      'visible',
    );

    const page2 = await app.server.inject({
      ...request,
      url: request.url + '&cursor=' + cursor,
    });
    expect(page2.statusCode).toBe(200);
    expect(page2.json()).toMatchObject({
      items: [{ id: older.id }],
      nextCursor: null,
    });
    expect(store.list).toHaveBeenNthCalledWith(
      2,
      owner,
      position,
      2,
      'visible',
    );
  } finally {
    await app.close();
  }
});

it('kiểm quyền hiện tại cho bài ẩn danh có ảnh trong đúng không gian', async () => {
  const groupId = randomUUID();
  const schoolId = randomUUID();
  const spaceId = randomUUID();
  const { privateKey } = generateKeyPairSync('ed25519');
  const client = createPostAudienceClient(
    {
      COMMUNITY_ORIGIN: 'http://community.test',
      SERVICE_SIGNING_KEY: privateKey
        .export({ type: 'pkcs8', format: 'pem' })
        .toString(),
      STARTUP_TIMEOUT_MS: 1000,
    },
    () => 1000,
  );
  const required = [
    permissionBit.VIEW_SPACE,
    permissionBit.POST,
    permissionBit.POST_ANONYMOUS,
    permissionBit.ATTACH_MEDIA,
  ];
  const bits = required.reduce((a, b) => a | b, 0n);
  let allowed = bits;
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe(communityRoutes.permissionCheck.path);
      expect(Object.fromEntries(url.searchParams)).toEqual({
        userId: owner,
        groupId,
        spaceId,
        includeScope: 'true',
        requireActive: 'true',
      });
      return Response.json({
        permissions: allowed.toString(),
        member: true,
        scope: { type: 'club', schoolId },
      });
    });
  try {
    const draft = {
      body: 'Bài trong nhóm',
      anonymous: true,
      mediaIds: [randomUUID()],
      audience: { kind: 'group-members', groupId, spaceId },
    } as const;
    const post = { ...draft, mediaIds: [...draft.mediaIds] };
    for (const flag of required) {
      allowed = bits & ~flag;
      expect(await client.placement(owner, post)).toBeUndefined();
    }
    allowed = bits;
    expect(await client.placement(owner, post)).toEqual({
      key: `group:${groupId}:members`,
      schoolId,
      scopeId: groupId,
      scopeType: 'group',
      spaceId,
    });
    expect(fetcher).toHaveBeenCalledTimes(5);
  } finally {
    fetcher.mockRestore();
  }
});

it('trả 400 trước khi truy vấn với con trỏ sai, bị sửa hoặc khác danh sách, bộ lọc', async () => {
  const { app, store } = await fixture();
  const feed = '/internal/v1/content/feed';
  const posts = '/internal/v1/admin/posts';
  const feedCursor = cursors.encode(position, 'feed.v1')!;
  const tampered = (feedCursor[0] === 'A' ? 'B' : 'A') + feedCursor.slice(1);
  try {
    for (const url of [
      feed + '?cursor=garbage',
      feed + '?cursor=' + tampered,
      posts + '?cursor=' + feedCursor,
      posts +
        '?status=visible&cursor=' +
        cursors.encode(position, 'admin-posts.v1:hidden'),
    ]) {
      const response = await app.server.inject({
        url,
        headers: headers(admin),
      });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
    }
    expect(store.list).not.toHaveBeenCalled();
  } finally {
    await app.close();
  }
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
      id: publicId,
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
