import { randomUUID } from 'node:crypto';
import {
  accountPermissionsChangedPayload,
  communityAccountPermissionsChanged,
  communityRoutes,
  permissionBit,
  toPermissionString,
  p1Paths,
  p1Routes,
} from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createGatewayService } from '../src/app.module.js';
import { createInternalHttp } from '../src/internal-http.js';
import { createPermissionCache } from '../src/permission-cache.js';

const userId = '01900000-0000-7000-8000-000000000011';
const accountId = '01900000-0000-7000-8000-000000000021';
const groupId = '01900000-0000-7000-8000-000000000031';
const spaceId = '01900000-0000-7000-8000-000000000041';
const otherId = '01900000-0000-7000-8000-000000000051';
const authorization = 'Bearer user-session';

async function fixture() {
  const registered: Array<[string, string]> = [];
  const outgoing: Headers[] = [];
  let revoked = false;
  const fetcher = vi.fn<typeof fetch>(async (input, options) => {
    const url = new URL(String(input));
    const headers = new Headers(options?.headers);
    if (url.pathname === communityRoutes.managerPermission.path) {
      return Response.json({
        manager:
          !revoked && url.searchParams.get('accountId') === accountId
            ? { role: 'editor', displayName: 'Trang CLB' }
            : null,
      });
    }
    if (url.pathname === communityRoutes.permissionCheck.path) {
      if (
        url.searchParams.get('id') ||
        url.searchParams.get('groupId') !== groupId ||
        url.searchParams.get('spaceId') !== spaceId
      )
        return new Response(null, { status: 404 });
      return Response.json({
        member: true,
        permissions: toPermissionString(permissionBit.MANAGE_ROLES),
      });
    }
    if (url.pathname === p1Routes.me.path)
      return Response.json({
        id: userId,
        displayName: 'Tên cá nhân',
        systemAdmin: false,
      });
    outgoing.push(headers);
    if (url.pathname.endsWith('/overwrites'))
      return Response.json({ items: [] });
    if (options?.method === 'PATCH' || options?.method === 'DELETE')
      return new Response(null, { status: 204 });
    return Response.json(
      {
        id: otherId,
        body: 'Nội dung',
        createdAt: '2026-12-07T00:00:00Z',
        anonymous: false,
        mine: false,
        author: { id: accountId, displayName: 'Trang CLB' },
      },
      { status: 201 },
    );
  });
  const call = createInternalHttp({
    origins: new Map(
      ['community', 'content', 'identity'].map((name) => [
        name,
        'http://' + name,
      ]),
    ),
    sign: () => 'service-signature',
    timeoutMs: () => 5000,
    fetcher,
  });
  const permissions = createPermissionCache({
    call,
    ttlMs: () => 5000,
    maxEntries: () => 10,
  });
  const service = createGatewayService({
    call,
    permissions,
    authenticate: async () => ({ userId, sessionId: userId }),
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
        server.addHook('onRoute', ({ method, url }) => {
          for (const verb of [method].flat()) registered.push([verb, url]);
        });
        service.routes(server);
      },
    },
    createLogger('silent'),
  );
  return {
    app,
    outgoing,
    fetcher,
    permissions,
    registered,
    revoke: () => {
      revoked = true;
    },
  };
}

it('chỉ chuyển header Gateway đã xác nhận và bỏ quyền ngay khi nhận sự kiện', async () => {
  const { app, outgoing, permissions, revoke } = await fixture();
  const post = (headers: Record<string, string>, anonymous = false) =>
    app.server.inject({
      method: 'POST',
      url: p1Paths.createPost,
      headers: { authorization, ...headers },
      payload: { anonymous, body: 'Nội dung' },
    });
  try {
    expect(
      (await post({ 'x-act-as': accountId, 'x-acting-account-id': otherId }))
        .statusCode,
    ).toBe(201);
    expect(outgoing[0]?.get('x-acting-account-id')).toBe(accountId);
    expect(outgoing[0]?.has('x-act-as')).toBe(false);
    expect((await post({ 'x-act-as': otherId })).json()).toMatchObject({
      status: 403,
      code: 'gateway.act_as_forbidden',
    });
    expect((await post({ 'x-act-as': 'sai-uuid' })).statusCode).toBe(400);
    expect((await post({ 'x-act-as': accountId }, true)).statusCode).toBe(400);
    expect(
      (
        await app.server.inject({
          url: p1Paths.feed,
          headers: { authorization, 'x-act-as': accountId },
        })
      ).statusCode,
    ).toBe(400);
    expect(outgoing).toHaveLength(1);

    revoke();
    expect((await post({ 'x-act-as': accountId })).statusCode).toBe(201);
    permissions.invalidate(communityAccountPermissionsChanged, {
      event_id: randomUUID(),
      entity_id: accountId,
      version: 1,
      payload: accountPermissionsChangedPayload.parse({ accountId, userId }),
    });
    expect((await post({ 'x-act-as': accountId })).json()).toMatchObject({
      status: 403,
      code: 'gateway.act_as_forbidden',
    });
    expect((await post({ 'x-acting-account-id': accountId })).statusCode).toBe(
      201,
    );
    expect(outgoing[2]?.has('x-acting-account-id')).toBe(false);
  } finally {
    await app.close();
  }
});

it('kiểm tra quyền theo cả nhóm lẫn không gian và khai báo đủ các tuyến đóng vai', async () => {
  const { app, outgoing, registered, fetcher } = await fixture();
  try {
    const overwrites = (group: string, space: string) =>
      app.server.inject({
        url: `/api/community/groups/${group}/spaces/${space}/overwrites`,
        headers: { authorization },
      });
    expect((await overwrites(groupId, spaceId)).statusCode).toBe(200);
    expect((await overwrites(groupId, otherId)).statusCode).toBe(404);
    expect((await overwrites(otherId, spaceId)).statusCode).toBe(404);
    expect(outgoing).toHaveLength(1);
    const url = p1Paths.deletePost.replace(':id', otherId);
    expect(
      (
        await app.server.inject({
          method: 'DELETE',
          url,
          headers: { authorization, 'x-act-as': accountId },
        })
      ).statusCode,
    ).toBe(204);
    expect(String(fetcher.mock.lastCall?.[0])).toContain('/acting-account');
    expect(outgoing[1]?.get('x-acting-account-id')).toBe(accountId);
    expect(
      (
        await app.server.inject({
          method: 'DELETE',
          url,
          headers: { authorization, 'x-acting-account-id': accountId },
        })
      ).statusCode,
    ).toBe(204);
    expect(String(fetcher.mock.lastCall?.[0])).toMatch(
      new RegExp('/' + otherId + '$', 'u'),
    );
    expect(outgoing[2]?.has('x-acting-account-id')).toBe(false);
    const actAsRoutes = Object.entries(p1Routes).filter(
      ([, route]) => 'actAs' in route && route.actAs,
    );
    expect(actAsRoutes.map(([key]) => key)).toEqual([
      'createPost',
      'editPost',
      'deletePagePost',
    ]);
    for (const [key, route] of actAsRoutes)
      expect(registered).toContainEqual([
        route.method,
        key === 'deletePagePost'
          ? p1Paths.deletePost
          : p1Paths[key as keyof typeof p1Paths],
      ]);
  } finally {
    await app.close();
  }
});
