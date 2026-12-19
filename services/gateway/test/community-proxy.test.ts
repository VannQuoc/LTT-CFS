import { generateKeyPairSync } from 'node:crypto';
import {
  communityPaths,
  communityRoutes,
  p1Failure,
  p1Routes,
  identityGatewayRoutes,
  academicRoutes,
} from '@ltt/contracts';
import {
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
  createServiceTokenVerifier,
} from '@ltt/service-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import { createInternalHttp } from '../src/internal-http.js';

const communityOrigin = 'http://community.example';
const identityOrigin = 'http://identity.example';
const authorization = 'Bearer community-test-token';
const headers = { authorization };
const id = '01900000-0000-7000-8abc-000000000001';
const userId = '01900000-0000-7000-8abc-000000000002';
const inviteCode = 'a2b3c4d5e6f7';
const invitePath = `/api/community/invites/${inviteCode}/accept`;
const account = {
  id,
  type: 'personal',
  handle: 'alice',
  displayName: 'Alice',
  bio: '',
  schoolId: null,
};
const profile = { ...account, handleChangedAt: null };
const school = {
  id,
  type: 'school',
  name: 'Lý Tự Trọng',
  schoolId: id,
  parentId: null,
  academicYear: null,
  status: 'active',
  membership: null,
  permissions: '0',
};
const role = {
  id,
  name: 'Điều hành',
  color: null,
  position: 1,
  permissions: '0',
  isEveryone: false,
};

async function fixture() {
  const key = generateKeyPairSync('ed25519');
  const fetcher = vi.fn<typeof fetch>();
  const verifyService = createServiceTokenVerifier(
    'community',
    async () => key.publicKey,
  );
  const log: string[] = [];
  const registered: { method: string; path: string; permission: unknown }[] =
    [];
  const service = createGatewayService({
    call: createInternalHttp({
      origins: new Map([
        ['community', communityOrigin],
        ['identity', identityOrigin],
        ['content', 'http://content.example'],
        ['media', 'http://media.example'],
      ]),
      sign: createServiceTokenSigner(
        'gateway',
        key.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      ),
      timeoutMs: () => 5000,
      fetcher,
    }),
    async authenticate(token) {
      if (`Bearer ${token}` === authorization) return { userId, sessionId: id };
    },
    rateLimit: { beforeAuth: () => 0, afterAuth: async () => 0 },
    publicOrigin: 'https://ltt.example',
    trustedPeers: [],
    async initialize() {},
    async isReady() {
      return true;
    },
    async stop() {},
    async close() {},
  });
  const app = await createServiceApp(
    {
      ...service,
      routes(server) {
        server.addHook('onRoute', ({ method, url, config }) => {
          for (const verb of [method].flat())
            registered.push({
              method: verb,
              path: url,
              permission: config?.permission,
            });
        });
        service.routes(server);
      },
    },
    createLogger('info', { write: (line: string) => log.push(line) }),
  );
  return { app, fetcher, registered, log, verifyService };
}

describe('Gateway chuyển tiếp Community', () => {
  let context: Awaited<ReturnType<typeof fixture>>;

  beforeEach(async () => {
    context = await fixture();
  });

  afterEach(async () => {
    await context.app.close();
  });

  it('công khai tối thiểu danh sách lớp và chỉ phiên đọc/đổi thông tin của mình', async () => {
    context.fetcher.mockResolvedValueOnce(
      Response.json({
        items: [{ id, name: '10A1', grade: 10 }],
        nextCursor: null,
      }),
    );
    const classes = await context.app.server.inject({
      url: academicRoutes.classes.publicPath.replace(':schoolId', id),
    });
    expect(classes.statusCode).toBe(200);
    const [input, init] = context.fetcher.mock.calls[0]!;
    expect(new Request(input, init).headers.get('authorization')).toBeNull();
    expect(
      (await context.app.server.inject({ url: academicRoutes.me.publicPath }))
        .statusCode,
    ).toBe(401);
    context.fetcher.mockResolvedValueOnce(
      Response.json({ grade: 10, cohort: 'K61', class: null }),
    );
    expect(
      (
        await context.app.server.inject({
          url: academicRoutes.me.publicPath,
          headers,
        })
      ).json(),
    ).toEqual({ grade: 10, cohort: 'K61', class: null });
    context.fetcher.mockResolvedValueOnce(
      Response.json({
        grade: 10,
        cohort: 'K61',
        class: null,
        pendingClassId: id,
      }),
    );
    expect(
      (
        await context.app.server.inject({
          method: 'PUT',
          url: academicRoutes.change.publicPath,
          headers,
          payload: { schoolId: id, classId: id },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await context.app.server.inject({
          method: 'PUT',
          url: academicRoutes.change.publicPath,
          headers,
          payload: { schoolId: id, classId: id, userId },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('identity/me thêm học vấn từ Community và vẫn tương thích khi Community chưa triển khai', async () => {
    const base = { id: userId, displayName: 'Bạn', systemAdmin: false };
    context.fetcher
      .mockResolvedValueOnce(Response.json(base))
      .mockResolvedValueOnce(
        Response.json({ grade: 10, cohort: 'K61', class: null }),
      );
    const enriched = await context.app.server.inject({
      url: '/api/identity/me',
      headers,
    });
    expect(enriched.statusCode).toBe(200);
    expect(enriched.json()).toMatchObject({
      grade: 10,
      cohort: 'K61',
      class: null,
    });
    context.fetcher
      .mockResolvedValueOnce(Response.json(base))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    const skew = await context.app.server.inject({
      url: '/api/identity/me',
      headers,
    });
    expect(skew.statusCode).toBe(200);
    expect(skew.json()).not.toHaveProperty('grade');
  });

  it('mở bản xem trước không phiên, giữ noindex và không chuyển token phiên', async () => {
    const token = 'a'.repeat(43);
    context.fetcher
      .mockResolvedValueOnce(Response.json({ kind: 'post', id }))
      .mockResolvedValueOnce(
        Response.json({ id, body: 'Bài công khai', author: null }),
      );
    const response = await context.app.server.inject({
      method: 'GET',
      url: communityPaths.resolveGuestShare.replace(':token', token),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers['x-robots-tag']).toBe('noindex');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual({
      kind: 'post',
      item: { id, body: 'Bài công khai', author: null },
    });
    expect(context.registered).toContainEqual({
      method: 'GET',
      path: '/api/content/profiles/:handle/posts',
      permission: 'OWN_SESSION',
    });
    expect(context.registered).toContainEqual({
      method: 'POST',
      path: identityGatewayRoutes.signupInvites.path,
      permission: 'OWN_SESSION',
    });
  });

  it('từ chối mã mời đăng ký ngoài trường đang là thành viên', async () => {
    context.fetcher.mockResolvedValueOnce(
      Response.json({
        keys: ['public'],
        revision: 0,
        blockedUserIds: [],
        spaces: [],
        accountId: null,
      }),
    );
    const response = await context.app.server.inject({
      method: 'POST',
      url: identityGatewayRoutes.signupInvites.path,
      headers,
      payload: { schoolId: id },
    });
    expect(response.statusCode).toBe(403);
    expect(context.fetcher).toHaveBeenCalledOnce();
  });

  it('đăng ký đúng một lần mỗi tuyến phiên và quản trị, giữ tuyến SERVICE nội bộ', () => {
    const expected = [];
    for (const route of Object.values(academicRoutes))
      expected.push({
        method: route.method,
        path: route.publicPath,
        permission: route.permission,
      });
    for (const [key, route] of Object.entries(communityRoutes)) {
      const publicPath = route.path.replace('/internal/v1/', '/api/');
      if (route.permission === 'SERVICE') {
        expect(communityPaths).not.toHaveProperty(key);
        expect(
          context.registered.some(
            ({ path }) => path === route.path || path === publicPath,
          ),
        ).toBe(false);
        continue;
      }
      expect(communityPaths).toHaveProperty(key, publicPath);
      expected.push({
        method: route.method,
        path: publicPath,
        permission: route.permission,
      });
    }
    const actual = context.registered.filter(({ path }) =>
      /^\/api\/(?:admin\/)?community(?:\/|$)/u.test(path),
    );
    expect(actual).toHaveLength(expected.length);
    expect(actual).toEqual(expect.arrayContaining(expected));
    expect(
      new Set(actual.map(({ method, path }) => `${method} ${path}`)).size,
    ).toBe(expected.length);
    expect(
      context.registered.some(({ path }) => path.startsWith('/internal/')),
    ).toBe(false);
  });

  const cases: readonly {
    key: keyof typeof communityRoutes;
    path: string;
    query?: string;
    normalized?: string;
    upstreamPath?: string;
    payload?: object;
    forwarded?: object;
    sent?: object;
    parsed?: object;
    status?: number;
  }[] = [
    { key: 'myAccount', path: '/api/community/me/account', sent: profile },
    {
      key: 'discoverGroups',
      path: '/api/community/groups/discover',
      query: '?schoolId=' + id,
      normalized: '?schoolId=' + id,
      sent: [
        { id, name: 'Nhóm thử', schoolId: id, joinPolicy: 'request_approval' },
      ],
    },
    {
      key: 'groupDiscovery',
      path: `/api/community/groups/${id}/discovery`,
      payload: { discoverability: 'discoverable', joinPolicy: 'invite_only' },
      forwarded: { discoverability: 'discoverable', joinPolicy: 'invite_only' },
      sent: {
        id,
        schoolId: id,
        name: 'Nhóm thử',
        type: 'club',
        academicYear: null,
        parentId: null,
        status: 'active',
        membership: null,
        permissions: '0',
        discoverability: 'discoverable',
        joinPolicy: 'invite_only',
      },
    },
    {
      key: 'updateMyAccount',
      path: '/api/community/me/account',
      payload: { displayName: '  Alice  ' },
      forwarded: { displayName: 'Alice' },
      sent: profile,
    },
    {
      key: 'accountByHandle',
      path: '/api/community/accounts/by-handle/%20ALICE%20',
      sent: account,
    },
    {
      key: 'joinGroup',
      path: `/api/community/groups/${id}/join`,
      sent: { status: 'pending' },
    },
    { key: 'acceptInvite', path: invitePath, sent: { status: 'member' } },
    {
      key: 'createRole',
      path: `/api/community/groups/${id}/roles`,
      payload: { name: '  Điều hành  ' },
      forwarded: { name: 'Điều hành' },
      sent: { ...role, name: ' Điều hành ' },
      parsed: role,
      status: 201,
    },
    {
      key: 'setTimeout',
      path: `/api/community/groups/${id.toUpperCase()}/members/${userId.toUpperCase()}/timeout`,
      upstreamPath: `/internal/v1/community/groups/${id}/members/${userId}/timeout`,
      payload: { minutes: 10 },
      forwarded: { minutes: 10 },
      status: 204,
    },
    {
      key: 'follow',
      path: `/api/community/accounts/${id}/follow`,
      sent: { status: 'active' },
    },
    {
      key: 'relations',
      path: '/api/community/relations',
      query: `?accounts=${id.toUpperCase()},${userId.toUpperCase()}`,
      normalized: `?accounts=${id}%2C${userId}`,
      sent: { items: [] },
    },
    {
      key: 'joinRequests',
      path: `/api/community/groups/${id}/join-requests`,
      query: '?limit=003',
      normalized: '?limit=3',
      sent: { items: [], nextCursor: null },
    },
    {
      key: 'createSchool',
      path: '/api/admin/community/schools',
      payload: { name: ' Lý Tự Trọng ' },
      forwarded: { name: 'Lý Tự Trọng', ownerUserId: null },
      sent: school,
      status: 201,
    },
  ];

  it.each(cases)('chuyển tiếp $key theo hợp đồng', async (testCase) => {
    const {
      key,
      path,
      status = 200,
      payload,
      forwarded,
      sent,
      parsed = sent,
      upstreamPath = path.replace('/api/', '/internal/v1/'),
      query = '',
      normalized = '',
    } = testCase;
    const route = communityRoutes[key];
    context.fetcher.mockImplementation(async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).origin === identityOrigin)
        return Response.json({ systemAdmin: true, verified: true });
      return sent === undefined
        ? new Response(null, { status })
        : Response.json(sent, { status });
    });

    const response = await context.app.server.inject({
      method: route.method,
      url: path + query,
      headers: { ...headers, 'x-service-token': 'client-token' },
      ...(payload && { payload }),
    });
    expect(response.statusCode).toBe(status);
    expect(response.headers['cache-control']).toBe('no-store');
    if (parsed) expect(response.json()).toEqual(parsed);
    else expect(response.body).toBe('');
    const calls = context.fetcher.mock.calls.map(
      ([input, init]) => new Request(input, init),
    );
    expect(calls.map(({ url }) => url)).toEqual([
      ...(route.permission === 'SYSTEM_ADMIN'
        ? [identityOrigin + p1Routes.adminAccess.path]
        : []),
      communityOrigin + upstreamPath + normalized,
    ]);
    const request = calls.at(-1);
    expect(request?.method).toBe(route.method);
    expect(request?.headers.get('authorization')).toBe(authorization);
    expect(
      await context.verifyService(
        request?.headers.get('x-service-token') ?? '',
        route,
      ),
    ).toBe('gateway');
    if (forwarded) expect(await request?.json()).toEqual(forwarded);
    else expect(request?.body).toBeNull();
  });

  it.each([
    {
      method: 'PUT',
      url: '/api/community/groups/invalid/members/invalid/timeout',
      payload: { minutes: 10 },
    },
    {
      method: 'PUT',
      url: `/api/community/groups/${id}/members/${userId}/timeout`,
      payload: { minutes: 0 },
    },
    {
      method: 'PUT',
      url: '/api/community/me/account',
      payload: { displayName: 'Alice', unexpected: true },
    },
    { method: 'GET', url: '/api/community/relations?accounts=invalid' },
    { method: 'GET', url: '/api/community/me/account?unexpected=raw' },
    {
      method: 'GET',
      url: `/api/community/relations?accounts=${id}&accounts=${userId}`,
    },
    {
      method: 'POST',
      url: '/api/admin/community/schools',
      payload: { name: '' },
    },
    {
      method: 'PUT',
      url: '/api/community/me/account',
      payload: '{',
      headers: { 'content-type': 'application/json' },
    },
    { method: 'POST', url: `/api/community/invites/${'a'.repeat(65)}/accept` },
  ] as const)(
    'trả 400 trước khi gọi upstream với $method $url',
    async (input) => {
      const response = await context.app.server.inject({
        ...input,
        headers: { ...headers, ...('headers' in input && input.headers) },
      });
      expect(response.statusCode).toBe(400);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.json()).toEqual(p1Failure('p1.invalid_request'));
      expect(context.fetcher).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['sai DTO thành công', () => Response.json({ ...profile, extra: userId })],
    ['JSON thành công hỏng', () => new Response('{')],
    ['sai status thành công', () => Response.json(profile, { status: 201 })],
    [
      'mã lỗi ngoài hợp đồng',
      () =>
        Response.json(
          { ...p1Failure('p1.conflict'), code: 'unknown' },
          { status: 409 },
        ),
    ],
    [
      'status lỗi lệch hợp đồng',
      () => Response.json(p1Failure('p1.conflict'), { status: 400 }),
    ],
    [
      'mất kết nối',
      () => {
        throw new TypeError('fetch failed', {
          cause: new Error('ECONNREFUSED'),
        });
      },
    ],
    [
      'không phân giải được DNS',
      () => {
        throw new TypeError('fetch failed', { cause: new Error('ENOTFOUND') });
      },
    ],
    [
      'hết thời gian',
      () => {
        throw new DOMException('Timed out', 'TimeoutError');
      },
    ],
  ] as const)('trả 503 khi upstream %s', async (_name, upstream) => {
    context.fetcher.mockImplementation(async () => upstream());
    const response = await context.app.server.inject({
      url: '/api/community/me/account',
      headers,
    });
    expect(response.statusCode).toBe(503);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.json()).toEqual(p1Failure('p1.unavailable'));
  });

  it('giữ nguyên problem hợp lệ và status của phản hồi rỗng', async () => {
    const conflict = {
      ...p1Failure('p1.conflict'),
      title: 'Handle đã có người dùng',
    };
    context.fetcher.mockResolvedValueOnce(
      Response.json(conflict, { status: 409 }),
    );
    const response = await context.app.server.inject({
      method: 'PUT',
      url: '/api/community/me/account',
      payload: { handle: 'alice' },
      headers,
    });
    expect(response.statusCode).toBe(409);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['content-type']).toContain(
      'application/problem+json',
    );
    expect(response.json()).toEqual(conflict);

    context.fetcher.mockResolvedValueOnce(Response.json({}, { status: 202 }));
    const empty = await context.app.server.inject({
      method: 'DELETE',
      url: `/api/community/accounts/${id}/follow`,
      headers,
    });
    expect(empty.statusCode).toBe(202);
    expect(empty.json()).toEqual({});
  });

  it.each([
    [false, false, 'p1.forbidden'],
    [true, false, 'p1.reauth_required'],
  ] as const)(
    'chặn tuyến quản trị với systemAdmin=%s và MFA=%s',
    async (systemAdmin, verified, code) => {
      context.fetcher.mockResolvedValueOnce(
        Response.json({ systemAdmin, verified }),
      );
      const response = await context.app.server.inject({
        method: 'POST',
        url: '/api/admin/community/schools',
        payload: { name: school.name },
        headers,
      });
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code });
      expect(context.fetcher.mock.calls.map(([url]) => String(url))).toEqual([
        identityOrigin + p1Routes.adminAccess.path,
      ]);
    },
  );

  it('chỉ ghi sự kiện lỗi khi phản hồi lời mời chứa dữ liệu không hợp lệ', async () => {
    context.fetcher.mockResolvedValueOnce(
      Response.json({ status: inviteCode, userId, authorization }),
    );
    const response = await context.app.server.inject({
      method: 'POST',
      url: invitePath,
      headers: { ...headers, 'x-request-id': userId },
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual(p1Failure('p1.unavailable'));
    expect(context.log).toHaveLength(1);
    expect(JSON.parse(context.log.join(''))).toEqual({
      level: 50,
      time: expect.any(Number),
      msg: 'service.requestFailed',
    });
    for (const secret of [inviteCode, userId, authorization, invitePath])
      expect(context.log.join('')).not.toContain(secret);
  });
});
