import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import {
  accessTokenPublicJwk,
  createAccessTokenVerifier,
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
  SettingsClient,
} from '@ltt/service-kit';
import type { SettingsEvent } from '@ltt/service-kit';
import {
  defaultAppearance,
  identityGatewayRoutes,
  p1Paths,
  p1Routes,
  settingsRegistry,
} from '@ltt/contracts';
import { describe, expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import { createGatewayAuthentication } from '../src/authentication.js';
import { createInternalHttp } from '../src/internal-http.js';
import { createGatewayRateLimit, readGatewayRates } from '../src/rate-limit.js';

const publicOrigin = 'https://ltt.example';
const identityOrigin = 'http://identity.example';
const peer = '192.0.2.7';
const incoming = 'a'.repeat(43);
const outgoing = 'b'.repeat(43);
const accessBody = {
  accessToken: 'new-access-token',
  expiresInSeconds: 600,
  refreshToken: outgoing,
  refreshExpiresAt: '2027-01-01T00:00:00Z',
};
const credentials = {
  email: 'account@example.test',
  password: 'password',
  device: 'Web',
};

async function fixture(
  rateLimit: ReturnType<typeof createGatewayRateLimit> = {
    beforeAuth: () => 0,
    afterAuth: async () => 0,
  },
) {
  const key = generateKeyPairSync('ed25519');
  const sessionId = randomUUID();
  const userId = randomUUID();
  const keys = new Map<string, typeof key.publicKey>();
  let clock = 0;
  const readSnapshot = vi.fn(async (_cursor?: string) => ({
    items: [],
    nextCursor: null,
  }));
  const lookup = vi.fn(async (_sessionId: string) => false);
  const auth = createGatewayAuthentication({
    verify: createAccessTokenVerifier({
      issuer: 'identity',
      audience: 'ltt',
      keyFor: async (kid) => keys.get(kid),
    }),
    list: readSnapshot,
    lookup,
    maxLagMs: () => 30_000,
    clock: () => clock,
  });
  const fetcher = vi.fn<typeof fetch>();
  const verifyService = createServiceTokenVerifier(
    'identity',
    async () => key.publicKey,
  );
  const call = createInternalHttp({
    origins: new Map([
      ['identity', identityOrigin],
      ['content', 'http://content.example'],
    ]),
    sign: createServiceTokenSigner(
      'gateway',
      key.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    ),
    timeoutMs: () => 5000,
    fetcher,
  });
  const app = await createServiceApp(
    createGatewayService({
      call,
      authenticate: auth.authenticate,
      rateLimit,
      publicOrigin,
      trustedPeers: [peer],
      async initialize() {
        await auth.hydrate();
      },
      async isReady() {
        return auth.ready;
      },
      async stop() {},
      async close() {},
    }),
    createLogger('silent'),
  );
  return {
    app,
    auth,
    lookup,
    fetcher,
    sessionId,
    verifyService,
    setClock(value: number) {
      clock = value;
    },
    issue(sid = sessionId, subject = userId) {
      const signing = generateKeyPairSync('ed25519');
      const { kid } = accessTokenPublicJwk(signing.publicKey);
      keys.set(kid, signing.publicKey);
      const encode = (value: object) =>
        Buffer.from(JSON.stringify(value)).toString('base64url');
      const issued = Math.floor(Date.now() / 1000);
      const input = [
        encode({ alg: 'EdDSA', typ: 'access+jwt', kid }),
        encode({
          iss: 'identity',
          aud: 'ltt',
          sub: subject,
          sid,
          jti: randomUUID(),
          iat: issued,
          exp: issued + 600,
        }),
      ].join('.');
      return {
        kid,
        authorization: `Bearer ${input}.${sign(null, Buffer.from(input), signing.privateKey).toString('base64url')}`,
      };
    },
    retire(kid: string) {
      keys.delete(kid);
    },
  };
}

describe('Gateway HTTP theo contracts', () => {
  it('đăng ký và chuyển tiếp đủ tuyến khám phá Content', async () => {
    const rate = vi.fn(async () => 0);
    const { app, fetcher, issue } = await fixture({
      beforeAuth: () => 0,
      afterAuth: rate,
    });
    const { authorization } = issue();
    const id = '01900000-0000-7000-8000-000000000001';
    const page = { items: [], nextCursor: null };
    const requests = [
      [
        p1Routes.hashtagFeed,
        p1Paths.hashtagFeed,
        { tag: 'de_thi' },
        '?limit=2',
        page,
      ],
      [
        p1Routes.trendingHashtags,
        p1Paths.trendingHashtags,
        { schoolId: id },
        '',
        [],
      ],
      [p1Routes.savedPosts, p1Paths.savedPosts, {}, '', page],
      [p1Routes.savePost, p1Paths.savedPost, { id }, '', null],
      [p1Routes.unsavePost, p1Paths.savedPost, { id }, '', null],
      [
        p1Routes.searchPosts,
        p1Paths.searchPosts,
        {},
        '?q=tim+kiem',
        [
          {
            id: randomUUID(),
            body: 'Tìm kiếm',
            createdAt: '2026-12-11T06:00:00.000Z',
            anonymous: true,
            author: null,
          },
        ],
      ],
    ] as const;
    const resolve = (template: string, params: Record<string, string>) =>
      template.replace(/:([a-zA-Z]+)/gu, (_, key: string) => params[key]!);
    try {
      for (const [route, path, params, query, result] of requests) {
        fetcher.mockResolvedValueOnce(
          result === null
            ? new Response(null, { status: 204 })
            : Response.json(result),
        );
        const response = await app.server.inject({
          method: route.method,
          url: resolve(path, params) + query,
          headers: { authorization },
        });
        expect(response.statusCode, `${route.method} ${path}`).toBe(
          result === null ? 204 : 200,
        );
        expect(response.headers['cache-control']).toBe('no-store');
        if (result !== null) expect(response.json()).toEqual(result);
        expect(String(fetcher.mock.lastCall?.[0])).toBe(
          'http://content.example' + resolve(route.path, params) + query,
        );
      }
      expect(rate).toHaveBeenCalledTimes(requests.length);
    } finally {
      await app.close();
    }
  });
  it('xác minh phiên rồi chuyển hướng tải bản xuất riêng tư', async () => {
    const { app, fetcher, issue } = await fixture();
    const id = randomUUID();
    const url = `/api/identity/me/exports/${id}/download`;
    const signed = 'https://storage.example.test/data.zip?signature=fake';
    try {
      expect((await app.server.inject({ method: 'GET', url })).statusCode).toBe(
        401,
      );
      expect(fetcher).not.toHaveBeenCalled();

      fetcher.mockResolvedValueOnce(Response.json({ url: signed }));
      const authorization = issue().authorization;
      const result = await app.server.inject({
        method: 'GET',
        url,
        headers: { authorization },
      });
      expect(result.statusCode).toBe(302);
      expect(result.headers.location).toBe(signed);
      expect(result.headers['cache-control']).toBe('private, no-store');
      expect(result.body).toBe('');
      expect(String(fetcher.mock.calls[0]?.[0])).toBe(
        `${identityOrigin}/internal/v1/identity/me/exports/${id}/download`,
      );

      for (const [status, code] of [
        [403, 'p1.reauth_required'],
        [404, 'p1.not_found'],
      ] as const) {
        fetcher.mockResolvedValueOnce(
          Response.json(
            { type: 'about:blank', title: code, status, code },
            { status },
          ),
        );
        const denied = await app.server.inject({
          method: 'GET',
          url,
          headers: { authorization },
        });
        expect(denied.statusCode).toBe(status);
        expect(denied.headers.location).toBeUndefined();
      }
    } finally {
      await app.close();
    }
  });

  it('chuyển tiếp các tuyến cảm xúc, kiểm đầu vào và kiểm lại phản hồi', async () => {
    const { app, fetcher, issue } = await fixture();
    const headers = { authorization: issue().authorization };
    const post = '01900000-0000-7000-8000-000000000021';
    const other = '01900000-0000-7000-8000-000000000022';
    const comment = randomUUID();
    const batchUrl = '/api/content/reactions';
    const items = [
      { target: 'post', id: post, counts: { like: 1 }, total: 1, mine: 'like' },
      {
        target: 'comment',
        id: comment,
        counts: { like: 1 },
        total: 1,
        mine: 'like',
      },
    ];
    try {
      for (const item of items) {
        const resource = item.target === 'post' ? 'posts' : 'comments';
        const url = `/api/content/${resource}/${item.id}/reaction`;
        const upstream = `http://content.example/internal/v1/content/${resource}/${item.id}/reaction`;
        fetcher.mockResolvedValueOnce(Response.json(item));
        const set = await app.server.inject({
          method: 'PUT',
          url,
          headers,
          payload: { kind: 'like' },
        });
        expect(set.statusCode).toBe(200);
        expect(set.headers['cache-control']).toBe('no-store');
        expect(set.json()).toEqual(item);
        expect(String(fetcher.mock.lastCall?.[0])).toBe(upstream);
        expect(fetcher.mock.lastCall?.[1]).toMatchObject({
          method: 'PUT',
          body: '{"kind":"like"}',
        });

        const empty = { ...item, counts: {}, total: 0, mine: null };
        fetcher.mockResolvedValueOnce(Response.json(empty));
        const clear = await app.server.inject({
          method: 'DELETE',
          url,
          headers,
        });
        expect(clear.statusCode).toBe(200);
        expect(clear.json()).toEqual(empty);
        expect(String(fetcher.mock.lastCall?.[0])).toBe(upstream);
        expect(fetcher.mock.lastCall?.[1]?.method).toBe('DELETE');
      }
      fetcher.mockResolvedValueOnce(Response.json({ items }));
      const batch = await app.server.inject({
        url: `${batchUrl}?posts=${post},${other}&comments=${comment}`,
        headers,
      });
      expect(batch.statusCode).toBe(200);
      expect(batch.json()).toEqual({ items });
      const forwarded = new URL(String(fetcher.mock.lastCall?.[0]));
      expect(forwarded.pathname).toBe(p1Routes.reactions.path);
      expect(Object.fromEntries(forwarded.searchParams)).toEqual({
        posts: `${post},${other}`,
        comments: comment,
      });

      fetcher.mockClear();
      for (const input of [
        {
          method: 'PUT',
          url: `/api/content/posts/${post}/reaction`,
          payload: { kind: 'Like!' },
        },
        {
          method: 'PUT',
          url: '/api/content/comments/sai/reaction',
          payload: { kind: 'like' },
        },
        { method: 'DELETE', url: '/api/content/posts/sai/reaction' },
        { method: 'GET', url: `${batchUrl}?comments=sai` },
      ] as const) {
        expect(
          (await app.server.inject({ ...input, headers })).statusCode,
        ).toBe(400);
      }
      expect(fetcher).not.toHaveBeenCalled();

      fetcher.mockResolvedValueOnce(
        Response.json({ items: [{ ...items[0], total: 9 }] }),
      );
      const invalid = await app.server.inject({
        url: `${batchUrl}?posts=${post}`,
        headers,
      });
      expect(invalid.statusCode).toBe(503);
      expect(invalid.json()).toMatchObject({ code: 'p1.unavailable' });
    } finally {
      await app.close();
    }
  });

  it('chuyển tiếp hai danh sách bình luận, tạo theo danh tính đã chọn và xoá', async () => {
    const { app, fetcher, issue } = await fixture();
    const actor = randomUUID();
    const id = randomUUID();
    const postId = '01900000-0000-7000-8000-000000000021';
    const url = '/api/content/posts/' + postId + '/comments';
    const headers = { authorization: issue(undefined, actor).authorization };
    const namedAuthor = { id: actor, displayName: 'Tên thật' };
    const named = {
      id: postId,
      postId,
      parentId: null,
      replyToId: null,
      body: 'Bình luận',
      createdAt: '2026-12-04T09:00:00.000Z',
      anonymous: false,
      author: namedAuthor,
      anonymousLabel: null,
      mine: true,
      removed: false,
      replyCount: 0,
    };
    const anonymous = {
      ...named,
      id,
      anonymous: true,
      author: null,
      anonymousLabel: { kind: 'alias', number: 1 },
    };
    const commentPath = p1Routes.comments.path.replace(':id', postId);
    const replyPath = p1Routes.commentReplies.path.replace(':id', id);
    const deletePath = p1Routes.deleteComment.path.replace(':id', id);
    const paths: string[] = [];
    try {
      fetcher.mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const { pathname, searchParams } = new URL(request.url);
        paths.push(pathname);
        expect(request.headers.get('authorization')).toBe(
          headers.authorization,
        );
        if (pathname === p1Routes.me.path)
          return Response.json({ ...namedAuthor, systemAdmin: false });
        if (pathname === deletePath && request.method === 'DELETE')
          return new Response(null, { status: 204 });
        if (pathname === commentPath && request.method === 'POST') {
          const payload = await request.json();
          expect(payload).toEqual(
            payload.anonymous
              ? { body: anonymous.body, anonymous: true, parentId: id }
              : {
                  body: named.body,
                  anonymous: false,
                  displayName: namedAuthor.displayName,
                },
          );
          return Response.json(
            payload.anonymous ? { ...anonymous, parentId: id } : named,
            { status: 201 },
          );
        }
        expect([commentPath, replyPath]).toContain(pathname);
        expect(request.method).toBe('GET');
        expect(Object.fromEntries(searchParams)).toEqual({
          cursor: 'opaque',
          limit: '2',
        });
        return Response.json({ items: [anonymous], nextCursor: null });
      });
      for (const path of [url, '/api/content/comments/' + id + '/replies']) {
        const response = await app.server.inject({
          url: path + '?cursor=opaque&limit=2',
          headers,
        });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({
          items: [anonymous],
          nextCursor: null,
        });
      }
      for (const item of [named, anonymous]) {
        const response = await app.server.inject({
          method: 'POST',
          url,
          headers,
          payload: {
            body: ' Bình luận ',
            anonymous: item.anonymous,
            ...(item.anonymous && { parentId: id }),
          },
        });
        expect(response.statusCode).toBe(201);
        expect(response.json()).toEqual(
          item.anonymous ? { ...item, parentId: id } : item,
        );
      }
      const removed = await app.server.inject({
        method: 'DELETE',
        url: '/api/content/comments/' + id,
        headers,
      });
      expect(removed.statusCode).toBe(204);
      for (const [method, badUrl] of [
        ['GET', '/api/content/posts/sai/comments'],
        ['POST', '/api/content/posts/sai/comments'],
        ['GET', '/api/content/comments/sai/replies'],
        ['DELETE', '/api/content/comments/sai'],
      ] as const) {
        const response = await app.server.inject({
          method,
          url: badUrl,
          headers,
          ...(method === 'POST' && {
            payload: { body: named.body, anonymous: false },
          }),
        });
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
      }
      expect(paths).toEqual([
        commentPath,
        replyPath,
        p1Routes.me.path,
        commentPath,
        commentPath,
        deletePath,
      ]);
      fetcher.mockResolvedValueOnce(
        Response.json({
          items: [{ ...anonymous, author: namedAuthor }],
          nextCursor: null,
        }),
      );
      const invalidResponse = await app.server.inject({ url, headers });
      expect(invalidResponse.statusCode).toBe(503);
      expect(invalidResponse.json()).toMatchObject({ code: 'p1.unavailable' });
      expect(invalidResponse.body).not.toContain(actor);
    } finally {
      await app.close();
    }
  });

  it('kiểm quyền và MFA trước khi ẩn hoặc hiện lại bình luận', async () => {
    const { app, fetcher, issue } = await fixture();
    const id = randomUUID();
    const headers = { authorization: issue().authorization };
    const paths: string[] = [];
    let systemAdmin = false;
    let verified = false;
    fetcher.mockImplementation(async (input) => {
      const path = new URL(input.toString()).pathname;
      paths.push(path);
      if (path === p1Routes.adminAccess.path)
        return Response.json({ systemAdmin, verified });
      return new Response(null, { status: 204 });
    });
    try {
      const request = {
        method: 'POST',
        url: '/api/admin/comments/' + id + '/hide',
        headers,
      } as const;
      expect((await app.server.inject(request)).json()).toMatchObject({
        code: 'p1.forbidden',
      });
      systemAdmin = true;
      expect((await app.server.inject(request)).json()).toMatchObject({
        code: 'p1.reauth_required',
      });
      expect(paths).toEqual([
        p1Routes.adminAccess.path,
        p1Routes.adminAccess.path,
      ]);
      verified = true;
      expect((await app.server.inject(request)).statusCode).toBe(204);
      expect(
        (
          await app.server.inject({
            ...request,
            url: '/api/admin/comments/' + id + '/restore',
          })
        ).statusCode,
      ).toBe(204);
      expect(paths.slice(2)).toEqual([
        p1Routes.adminAccess.path,
        p1Routes.hideComment.path.replace(':id', id),
        p1Routes.adminAccess.path,
        p1Routes.restoreComment.path.replace(':id', id),
      ]);
    } finally {
      await app.close();
    }
  });

  it('chuyển tiếp GET và PUT giao diện qua phiên của chính người dùng', async () => {
    const { app, fetcher, issue, verifyService } = await fixture();
    const { authorization } = issue();
    const url = '/api/identity/me/preferences';
    let persisted: unknown = { appearance: defaultAppearance };
    try {
      fetcher.mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const route =
          request.method === 'GET'
            ? p1Routes.preferences
            : p1Routes.updatePreferences;
        expect(new URL(request.url).pathname).toBe(route.path);
        expect(request.headers.get('authorization')).toBe(authorization);
        expect(
          await verifyService(
            request.headers.get('x-service-token') ?? '',
            route,
          ),
        ).toBe('gateway');
        if (request.method === 'PUT') persisted = await request.json();
        return Response.json(persisted);
      });
      expect((await app.server.inject({ url })).statusCode).toBe(401);
      const headers = { authorization };
      const before = await app.server.inject({ url, headers });
      expect(before.statusCode).toBe(200);
      expect(before.json()).toEqual({ appearance: defaultAppearance });
      const payload = { appearance: { ...defaultAppearance, mode: 'dark' } };
      const injected = await app.server.inject({
        method: 'PUT',
        url,
        headers,
        payload: { ...payload, userId: 'other' },
      });
      expect(injected.statusCode).toBe(400);
      expect(fetcher).toHaveBeenCalledTimes(1);
      const updated = await app.server.inject({
        method: 'PUT',
        url,
        headers,
        payload,
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.json()).toEqual(payload);
      expect(updated.headers['cache-control']).toBe('no-store');
    } finally {
      await app.close();
    }
  });

  it('chuyển tiếp ba thao tác xoá tài khoản, chặn đầu vào ngoài hợp đồng và kiểm phản hồi', async () => {
    const { app, fetcher, issue, verifyService } = await fixture();
    const headers = { authorization: issue().authorization };
    const url = '/api/identity/me/erasure';
    const none = { status: 'none', dueAt: null };
    const pending = { status: 'pending', dueAt: '2027-01-01T00:00:00+07:00' };
    const routes = {
      GET: p1Routes.erasure,
      POST: p1Routes.requestErasure,
      DELETE: p1Routes.cancelErasure,
    } as const;
    try {
      fetcher.mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const route = routes[request.method as keyof typeof routes];
        expect(request.url).toBe(identityOrigin + route.path);
        expect(request.headers.get('authorization')).toBe(
          headers.authorization,
        );
        expect(
          await verifyService(
            request.headers.get('x-service-token') ?? '',
            route,
          ),
        ).toBe('gateway');
        expect(request.body).toBeNull();
        return Response.json(request.method === 'POST' ? pending : none);
      });
      for (const method of ['GET', 'POST', 'DELETE'] as const) {
        expect(
          (await app.server.inject({ method, url: url + '?userId=x', headers }))
            .statusCode,
        ).toBe(400);
      }
      for (const method of ['GET', 'POST', 'DELETE'] as const) {
        expect(
          (
            await app.server.inject({
              method,
              url,
              headers,
              payload: { userId: 'other' },
            })
          ).statusCode,
        ).toBe(400);
      }
      expect(fetcher).not.toHaveBeenCalled();
      for (const method of ['GET', 'POST', 'DELETE'] as const) {
        const response = await app.server.inject({ method, url, headers });
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual(method === 'POST' ? pending : none);
        expect(response.headers['cache-control']).toBe('no-store');
      }
      expect(fetcher).toHaveBeenCalledTimes(3);
      fetcher.mockResolvedValueOnce(
        Response.json({ ...pending, userId: 'unexpected' }),
      );
      const invalid = await app.server.inject({ method: 'GET', url, headers });
      expect(invalid.statusCode).toBe(503);
      expect(invalid.headers['cache-control']).toBe('no-store');
    } finally {
      await app.close();
    }
  });

  it('kiểm quyền và MFA hiện tại trước khi chuyển tiếp mọi thao tác quản trị', async () => {
    const { app, fetcher, issue } = await fixture();
    const headers = {
      authorization: issue().authorization,
      'x-system-admin': 'true',
    };
    let systemAdmin = false;
    let verified = false;
    const calls: string[] = [];
    try {
      fetcher.mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        calls.push(path);
        expect(request.headers.get('authorization')).toBe(
          headers.authorization,
        );
        if (path === p1Routes.adminAccess.path)
          return Response.json({ systemAdmin, verified });
        if (path === p1Routes.postCounts.path)
          return Response.json({ posts: 4, postsToday: 2, hiddenPosts: 1 });
        if (path === p1Routes.userCount.path)
          return Response.json({ users: 3 });
        throw new Error('Tuyến thử không hợp lệ.');
      });
      const stats = () =>
        app.server.inject({ url: '/api/admin/stats', headers });
      const denied = await stats();
      expect(denied.statusCode).toBe(403);
      expect(denied.json()).toMatchObject({ code: 'p1.forbidden' });
      systemAdmin = true;
      const reauth = await stats();
      expect(reauth.statusCode).toBe(403);
      expect(reauth.json()).toMatchObject({ code: 'p1.reauth_required' });
      expect(calls).toEqual([
        p1Routes.adminAccess.path,
        p1Routes.adminAccess.path,
      ]);
      verified = true;
      const response = await stats();
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        users: 3,
        posts: 4,
        postsToday: 2,
        hiddenPosts: 1,
      });
      systemAdmin = false;
      expect((await stats()).statusCode).toBe(403);
      expect(calls.slice(2)).toEqual([
        p1Routes.adminAccess.path,
        p1Routes.postCounts.path,
        p1Routes.userCount.path,
        p1Routes.adminAccess.path,
      ]);
    } finally {
      await app.close();
    }
  });

  it('chuyển tiếp xác minh OTP và reset qua token Identity và IP tin cậy', async () => {
    const { app, fetcher, verifyService } = await fixture();
    try {
      fetcher.mockImplementation(async (input, init) => {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        const definition = [
          identityGatewayRoutes.resendOtp,
          identityGatewayRoutes.requestPasswordReset,
        ].find(({ route }) => route.path === path);
        if (!definition) throw new Error('Unexpected Identity route');
        expect(
          await verifyService(
            request.headers.get('x-service-token') ?? '',
            definition.route,
          ),
        ).toBe('gateway');
        expect(await request.json()).toEqual({
          email: credentials.email,
          source: '192.0.2.9',
        });
        return Response.json({ accepted: true }, { status: 202 });
      });
      for (const path of ['/email/resend', '/password-reset']) {
        const response = await app.server.inject({
          method: 'POST',
          url: '/api/v1/auth' + path,
          remoteAddress: peer,
          headers: { 'cf-connecting-ip': '192.0.2.9' },
          payload: { email: credentials.email },
        });
        expect(response.statusCode).toBe(202);
        expect(response.headers['referrer-policy']).toBe('no-referrer');
      }
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });

  it('giữ trần IP khi Valkey lỗi và trả 429 kèm Retry-After cho request đồng thời', async () => {
    let now = 0;
    const distributed = vi.fn(async () => {
      throw new Error('Valkey offline');
    });
    const { app, fetcher } = await fixture(
      createGatewayRateLimit({
        rates: () => ({
          ip: 1,
          user: 1,
          localIp: 2,
          localUser: 2,
          localTotal: 20,
        }),
        maxLocalKeys: () => 20,
        distributed,
        clock: () => now,
      }),
    );
    const login = (ip: string) =>
      app.server.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: peer,
        headers: { 'cf-connecting-ip': ip },
        payload: credentials,
      });
    try {
      fetcher.mockImplementation(async () => Response.json(accessBody));
      const replies = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          login(index % 2 ? '2001:db8::1' : '2001:0db8:0:0:0:0:0:1'),
        ),
      );
      expect(replies.filter((reply) => reply.statusCode === 200)).toHaveLength(
        2,
      );
      const limited = replies.filter((reply) => reply.statusCode === 429);
      expect(limited).toHaveLength(6);
      for (const reply of limited) {
        expect(reply.headers['retry-after']).toBe('1');
        expect(reply.headers['content-type']).toContain(
          'application/problem+json',
        );
        expect(reply.json()).toMatchObject({
          status: 429,
          code: 'identity.rate_limited',
        });
      }
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(distributed).toHaveBeenCalledTimes(2);
      expect((await login('2001:db8::2')).statusCode).toBe(200);
      now = 500_000;
      expect((await login('2001:db8::1')).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('đọc khóa registry trực tiếp và dùng tài khoản đã xác thực qua nhiều IP và phiên', async () => {
    let emit: ((event: SettingsEvent) => void) | undefined;
    const key = 'ratelimit.gateway.userPerSecond';
    const settings = new SettingsClient(
      {
        async connect(_reader, receive) {
          emit = receive;
          return [{ scope: 'platform', key, version: 1, value: 1 }];
        },
      },
      { reader: 'gateway', appEnv: 'dev' },
    );
    await settings.start();
    const distributed = vi.fn(
      async (_keys: readonly string[], quotas: readonly number[]) =>
        quotas[1] === 1 ? 1_250_000 : 0,
    );
    const { app, fetcher, issue, sessionId } = await fixture(
      createGatewayRateLimit({
        rates: () => readGatewayRates(settings),
        maxLocalKeys: () => settings.get('ratelimit.gateway.localMaxKeys'),
        distributed,
        clock: () => 0,
      }),
    );
    const get = (ip: string, authorization: string) =>
      app.server.inject({
        method: 'GET',
        url: '/api/v1/auth/sessions',
        remoteAddress: peer,
        headers: { 'cf-connecting-ip': ip, authorization },
      });
    try {
      fetcher.mockImplementation(async () =>
        Response.json({ items: [], nextCursor: null }),
      );
      const subject = randomUUID();
      const first = await get(
        '198.51.100.1',
        issue(sessionId, subject).authorization,
      );
      expect(first.statusCode).toBe(429);
      expect(first.headers['retry-after']).toBe('2');
      expect(fetcher).not.toHaveBeenCalled();
      expect(distributed).toHaveBeenLastCalledWith(
        ['ip:198.51.100.1', `user:${subject}`],
        [settingsRegistry['ratelimit.gateway.ipPerSecond'].default, 1],
      );
      emit?.({
        type: 'update',
        update: { scope: 'platform', key, version: 2, value: 2 },
      });
      expect(
        (await get('198.51.100.2', issue(randomUUID(), subject).authorization))
          .statusCode,
      ).toBe(200);
      expect(distributed).toHaveBeenLastCalledWith(
        ['ip:198.51.100.2', `user:${subject}`],
        [settingsRegistry['ratelimit.gateway.ipPerSecond'].default, 2],
      );
      expect((await get('198.51.100.3', 'Bearer unknown')).statusCode).toBe(
        401,
      );
      expect(distributed).toHaveBeenLastCalledWith(
        ['ip:198.51.100.3'],
        [settingsRegistry['ratelimit.gateway.ipPerSecond'].default],
      );
    } finally {
      settings.stop();
      await app.close();
    }
  });

  it('bỏ qua IP tự khai từ kết nối ngoài danh sách Tunnel', async () => {
    const distributed = vi.fn(async () => 0);
    const { app } = await fixture(
      createGatewayRateLimit({
        rates: () => ({
          ip: 1,
          user: 1,
          localIp: 1,
          localUser: 1,
          localTotal: 20,
        }),
        maxLocalKeys: () => 20,
        distributed,
        clock: () => 0,
      }),
    );
    const refresh = (ip: string) =>
      app.server.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        remoteAddress: '192.0.2.99',
        headers: { 'cf-connecting-ip': ip },
      });
    try {
      expect((await refresh('198.51.100.1')).statusCode).toBe(401);
      expect((await refresh('198.51.100.2')).statusCode).toBe(429);
      expect(distributed.mock.calls).toHaveLength(1);
      expect(distributed).toHaveBeenCalledWith(['ip:192.0.2.99'], [1]);
    } finally {
      await app.close();
    }
  });

  it('chuyển đăng ký và đăng nhập bằng IP Tunnel và token có đúng đích', async () => {
    const { app, fetcher, verifyService } = await fixture();
    try {
      fetcher
        .mockResolvedValueOnce(
          Response.json({ accepted: true }, { status: 202 }),
        )
        .mockResolvedValueOnce(Response.json(accessBody));
      for (const path of ['register', 'login']) {
        const response = await app.server.inject({
          method: 'POST',
          url: `/api/v1/auth/${path}`,
          remoteAddress: peer,
          headers: {
            'cf-connecting-ip': '2001:db8::1',
            'x-forwarded-for': '198.51.100.12',
            'x-service-token': 'from-client',
            authorization: 'Bearer unrelated',
          },
          payload:
            path === 'login'
              ? credentials
              : {
                  email: credentials.email,
                  password: credentials.password,
                  displayName: 'Học sinh',
                  birthDate: '2010-01-01',
                  schoolName: 'Lý Tự Trọng',
                },
        });
        const [url, request] = fetcher.mock.calls.at(-1) ?? [];
        const headers = new Headers(request?.headers);
        const internalPath = `/internal/v1/auth/${path}` as const;
        expect(String(url)).toBe(identityOrigin + internalPath);
        expect(request?.redirect).toBe('error');
        expect(JSON.parse(String(request?.body))).toMatchObject({
          source: '2001:db8::1',
        });
        expect(headers.has('authorization')).toBe(false);
        expect(headers.has('x-forwarded-for')).toBe(false);
        expect(
          await verifyService(headers.get('x-service-token') ?? '', {
            method: 'POST',
            path: internalPath,
          }),
        ).toBe('gateway');
        if (path === 'register') {
          expect(response.statusCode).toBe(202);
          expect(response.json()).toEqual({ accepted: true });
        } else {
          expect(response.statusCode).toBe(200);
          expect(response.json()).toEqual({
            accessToken: accessBody.accessToken,
            expiresInSeconds: 600,
          });
          expect(response.headers['set-cookie']).toBe(
            `__Secure-rt=${outgoing}; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Expires=Fri, 01 Jan 2027 00:00:00 GMT`,
          );
          expect(response.headers['cache-control']).toBe('no-store');
        }
      }
    } finally {
      await app.close();
    }
  });

  it('chặn tuyến chưa khai báo và IP do nguồn khác gửi', async () => {
    const { app, fetcher } = await fixture();
    try {
      for (const url of [
        '/api/v1/auth/unknown',
        '/api/v1/auth/revocations',
        '/internal/v1/auth/login',
      ]) {
        expect(
          (await app.server.inject({ method: 'POST', url })).statusCode,
        ).toBe(404);
      }
      const input = {
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: credentials,
      } as const;
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: '198.51.100.51',
            headers: { 'cf-connecting-ip': '192.0.2.1' },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: peer,
            headers: { 'cf-connecting-ip': '192.0.2.1, 198.51.100.12' },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.server.inject({
            ...input,
            remoteAddress: peer,
            headers: { 'cf-connecting-ip': '192.0.2.1' },
            payload: { ...credentials, source: '192.0.2.12' },
          })
        ).statusCode,
      ).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('refresh qua cookie đúng Origin và chỉ gửi token refresh trong body nội bộ', async () => {
    const { app, fetcher } = await fixture();
    try {
      fetcher.mockResolvedValueOnce(Response.json(accessBody));
      const refresh = (origin: string, cookie: string) =>
        app.server.inject({
          method: 'POST',
          url: '/api/v1/auth/refresh',
          headers: { origin, cookie },
        });
      expect(
        (await refresh('https://other.example', `__Secure-rt=${incoming}`))
          .statusCode,
      ).toBe(401);
      expect(
        (
          await refresh(
            publicOrigin,
            `__Secure-rt=${incoming}; __Secure-rt=${incoming}`,
          )
        ).statusCode,
      ).toBe(401);
      expect(fetcher).not.toHaveBeenCalled();
      const response = await refresh(
        publicOrigin,
        `other=hidden; __Secure-rt=${incoming}`,
      );
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        accessToken: accessBody.accessToken,
        expiresInSeconds: 600,
      });
      expect(response.headers['set-cookie']).toContain(
        `__Secure-rt=${outgoing};`,
      );
      const [url, options] = fetcher.mock.calls[0] ?? [];
      expect(String(url)).toBe(`${identityOrigin}/internal/v1/auth/refresh`);
      expect(JSON.parse(String(options?.body))).toEqual({
        refreshToken: incoming,
      });
      expect(new Headers(options?.headers).has('cookie')).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('giữ bearer gốc, đổi khóa và từ chối phiên bị thu hồi hoặc tra dự phòng lỗi', async () => {
    const { app, auth, fetcher, lookup, issue, retire, sessionId, setClock } =
      await fixture();
    try {
      const first = issue();
      const second = issue();
      const get = (authorization: string) =>
        app.server.inject({
          method: 'GET',
          url: '/api/v1/auth/sessions?cursor=page%2Fone',
          headers: { authorization },
        });
      const remove = () =>
        app.server.inject({
          method: 'DELETE',
          url: `/api/v1/auth/sessions/${sessionId}`,
          headers: { authorization: second.authorization },
        });
      fetcher.mockImplementation(async (_url, options) =>
        options?.method === 'DELETE'
          ? new Response(null, { status: 204 })
          : Response.json({ items: [], nextCursor: null }),
      );
      expect((await get(first.authorization)).statusCode).toBe(200);
      const [url, request] = fetcher.mock.calls[0] ?? [];
      expect(String(url)).toBe(
        `${identityOrigin}/internal/v1/auth/sessions?cursor=page%2Fone`,
      );
      expect(new Headers(request?.headers).get('authorization')).toBe(
        first.authorization,
      );
      retire(first.kid);
      expect((await get(first.authorization)).statusCode).toBe(401);
      expect((await get(second.authorization)).statusCode).toBe(200);
      auth.caughtUp(0);
      expect((await remove()).statusCode).toBe(204);
      expect(lookup).not.toHaveBeenCalled();
      setClock(30_000);
      lookup
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('Identity offline'));
      expect((await remove()).statusCode).toBe(401);
      expect((await remove()).statusCode).toBe(503);
      expect(lookup.mock.calls).toEqual([[sessionId], [sessionId]]);
      await auth.handle({
        event_id: randomUUID(),
        entity_id: sessionId,
        version: 1,
        payload: { revokedAt: new Date().toISOString() },
      });
      expect((await get(second.authorization)).statusCode).toBe(401);
      expect((await remove()).statusCode).toBe(401);
      expect(fetcher).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });
});
