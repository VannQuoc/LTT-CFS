import { randomBytes } from 'node:crypto';
import { communityRoutes } from '@ltt/contracts';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Accounts } from '../src/modules/accounts/application/accounts.js';
import type {
  Account,
  AccountLimits,
  AccountStore,
  AccountTransaction,
  Manager,
} from '../src/modules/accounts/application/accounts.js';
import { generateHandle } from '../src/modules/accounts/domain/handles.js';
import { registerAccountRoutes } from '../src/modules/accounts/http/routes.js';

const id = '019aeabc-0000-7000-8000-000000000001';
const owner = '9a2b18cf-4264-466a-975f-c3af10851635';
const admin = 'b6a84132-6472-476c-90b2-4cbdaedfcde8';
const editor = 'cfbca70a-63f0-4919-aa7a-0f9cdd8b4d6b';
const outsider = 'e9ff7e79-795e-4478-a7a3-8fc9fb7fe461';
const addedAt = '2026-12-04T12:00:00.000Z';
const account: Account = {
  id,
  type: 'personal',
  handle: 'my_handle',
  displayName: 'Trang thử',
  bio: '',
  schoolId: null,
  handleChangedAt: null,
};
const page: Account = { ...account, type: 'group_page' };
const publicPage = {
  id,
  type: page.type,
  handle: page.handle,
  displayName: page.displayName,
  bio: '',
  schoolId: null,
};
const managers: Manager[] = [
  { userId: owner, role: 'owner', addedAt },
  { userId: admin, role: 'admin', addedAt },
  { userId: editor, role: 'editor', addedAt },
];

const tx = {
  lockMine: vi.fn(async () => account),
  lockAccount: vi.fn(async () => page),
  groupType: vi.fn<AccountTransaction['groupType']>(),
  claimHandle: vi.fn(async () => true),
  updateProfile: vi.fn<AccountTransaction['updateProfile']>(
    async (current, update) => ({
      ...current,
      handle: update.handle ?? current.handle,
      displayName: update.displayName ?? current.displayName,
      bio: update.bio ?? current.bio,
      schoolId:
        update.schoolId === undefined ? current.schoolId : update.schoolId,
    }),
  ),
  insertPage: vi.fn(async () => publicPage),
  managers: vi.fn(async () => managers),
  insertManager: vi.fn<AccountTransaction['insertManager']>(),
  setRole: vi.fn<AccountTransaction['setRole']>(),
  removeManager: vi.fn<AccountTransaction['removeManager']>(),
} satisfies AccountTransaction;
const startTransaction = vi.fn();
const store = {
  findMine: vi.fn<AccountStore['findMine']>(async () => account),
  tryCreateMine: vi.fn<AccountStore['tryCreateMine']>(),
  byHandle: vi.fn<AccountStore['byHandle']>(async () => publicPage),
  transaction<T>(run: (transaction: AccountTransaction) => Promise<T>) {
    startTransaction();
    return run(tx);
  },
} satisfies AccountStore;
const defaults: AccountLimits = {
  reserveDays: 30,
  reserved: ['admin'],
  displayNameMaxLength: 64,
  bioMaxLength: 300,
  maxManagers: 20,
};
const limits = vi.fn(() => defaults);
const verifyService = vi.fn(async (token: string) =>
  token === 'gateway-test' ? 'gateway' : undefined,
);
const verifyAccess = vi.fn(async (token: string) =>
  managers.some((manager) => manager.userId === token) || token === outsider
    ? { userId: token }
    : undefined,
);
const logger = createLogger('silent');
const log = vi.spyOn(logger, 'log');
let app: Awaited<ReturnType<typeof createServiceApp>>;

beforeEach(async () => {
  vi.clearAllMocks();
  app = await createServiceApp(
    {
      routes(server) {
        registerAccountRoutes(server, {
          accounts: new Accounts(
            store,
            () => generateHandle(randomBytes),
            () => 5,
          ),
          verifyService,
          verifyAccess,
          limits,
        });
      },
      async initialize() {},
      async isReady() {
        return true;
      },
      async stop() {},
      async close() {},
    },
    logger,
  );
});

afterEach(async () => app.close());

type RouteName = keyof typeof communityRoutes;
const samplePage = {
  type: 'group_page',
  handle: 'test_page',
  displayName: 'Trang thử',
  ownerUserId: outsider,
};
const payloads: Partial<Record<RouteName, object>> = {
  updateMyAccount: { displayName: 'Tên thử' },
  addManager: { role: 'editor', userId: outsider },
  changeManagerRole: { role: 'editor' },
  transferOwnership: { userId: editor },
  createPageAccount: samplePage,
};

function request(
  name: RouteName,
  options: {
    actor?: string;
    target?: string;
    handle?: string;
    body?: object;
    headers?: Record<string, string>;
  } = {},
) {
  const route = communityRoutes[name];
  const url = route.path
    .replace(':id', id)
    .replace(':userId', options.target ?? editor)
    .replace(':handle', options.handle ?? 'my_handle');
  const payload = options.body ?? payloads[name];
  return app.server.inject({
    method: route.method,
    url,
    headers: options.headers ?? {
      'x-service-token': 'gateway-test',
      authorization: `Bearer ${options.actor ?? owner}`,
    },
    ...(payload ? { payload } : {}),
  });
}

function expectNoStoreCalls() {
  for (const method of [
    store.findMine,
    store.tryCreateMine,
    store.byHandle,
    startTransaction,
  ])
    expect(method).not.toHaveBeenCalled();
}

it.each([
  'myAccount',
  'updateMyAccount',
  'accountByHandle',
  'managers',
  'addManager',
  'changeManagerRole',
  'removeManager',
  'transferOwnership',
  'createPageAccount',
] as const)('xác thực hai token cho tuyến %s', async (name) => {
  for (const headers of [
    { authorization: `Bearer ${owner}` },
    { 'x-service-token': 'wrong', authorization: `Bearer ${owner}` },
    { 'x-service-token': 'gateway-test' },
    { 'x-service-token': 'gateway-test', authorization: 'Bearer wrong' },
    { 'x-service-token': 'gateway-test', authorization: `Basic ${owner}` },
  ]) {
    const response = await request(name, {
      headers: { ...headers } as Record<string, string>,
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: 'p1.invalid_session' });
    expect(response.headers['cache-control']).toBe('no-store');
  }
  expectNoStoreCalls();
});

it.each([
  ['updateMyAccount', {}],
  ['addManager', { role: 'owner', userId: outsider }],
  ['changeManagerRole', { role: 'owner' }],
  ['transferOwnership', { userId: 'x' }],
  ['createPageAccount', { ...samplePage, password: 'x' }],
] as const)(
  'từ chối body sai tại %s trước khi gọi store',
  async (name, body) => {
    const response = await request(name, { body });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'p1.invalid_request' });
    expectNoStoreCalls();
  },
);

it('tra handle chuẩn hoá và từ chối handle sai trước khi đọc', async () => {
  const invalid = await request('accountByHandle', { handle: 'Bad..Handle' });
  expect(invalid.statusCode).toBe(400);
  expectNoStoreCalls();
  const response = await request('accountByHandle', {
    handle: '%20MY_HANDLE%20',
  });
  expect(response.statusCode).toBe(200);
  expect(store.byHandle).toHaveBeenCalledExactlyOnceWith('my_handle', owner);
  expect(response.json()).toEqual(publicPage);
});

it('đọc lại giới hạn hồ sơ từ cấu hình cho từng lần cập nhật', async () => {
  limits
    .mockReturnValueOnce({ ...defaults, displayNameMaxLength: 3 })
    .mockReturnValueOnce({ ...defaults, bioMaxLength: 0 });
  expect(
    (await request('updateMyAccount', { body: { displayName: 'abcd' } }))
      .statusCode,
  ).toBe(400);
  expect(
    (await request('updateMyAccount', { body: { bio: 'a' } })).statusCode,
  ).toBe(400);
  expectNoStoreCalls();
  const response = await request('updateMyAccount', {
    body: { displayName: 'abcd', bio: 'a' },
  });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({ displayName: 'abcd', bio: 'a' });
  expect(limits).toHaveBeenCalledTimes(3);
});

it.each([
  ['managers', outsider, editor, 404, 'p1.not_found'],
  ['addManager', outsider, editor, 404, 'p1.not_found'],
  ['changeManagerRole', outsider, editor, 404, 'p1.not_found'],
  ['removeManager', outsider, editor, 404, 'p1.not_found'],
  ['transferOwnership', outsider, editor, 404, 'p1.not_found'],
  ['addManager', editor, editor, 403, 'p1.forbidden'],
  ['changeManagerRole', editor, editor, 403, 'p1.forbidden'],
  ['changeManagerRole', admin, editor, 403, 'p1.forbidden'],
  ['changeManagerRole', owner, owner, 403, 'p1.forbidden'],
  ['changeManagerRole', owner, outsider, 404, 'p1.not_found'],
  ['removeManager', owner, owner, 409, 'p1.conflict'],
  ['removeManager', admin, owner, 403, 'p1.forbidden'],
  ['removeManager', editor, admin, 403, 'p1.forbidden'],
  ['removeManager', owner, outsider, 404, 'p1.not_found'],
  ['transferOwnership', admin, editor, 403, 'p1.forbidden'],
  ['transferOwnership', editor, admin, 403, 'p1.forbidden'],
] as const)(
  'bảo vệ tuyến %s với người gọi %s và người đích %s',
  async (name, actor, target, status, code) => {
    const response = await request(name, { actor, target });
    expect(response.statusCode).toBe(status);
    expect(response.json()).toMatchObject({ code });
    expect(tx.insertManager).not.toHaveBeenCalled();
    expect(tx.setRole).not.toHaveBeenCalled();
    expect(tx.removeManager).not.toHaveBeenCalled();
  },
);

it.each([
  'managers',
  'addManager',
  'changeManagerRole',
  'removeManager',
  'transferOwnership',
] as const)(
  'trả 404 cho tuyến quản lý %s trên tài khoản cá nhân',
  async (name) => {
    tx.lockAccount.mockResolvedValueOnce(account);
    expect((await request(name)).statusCode).toBe(404);
    expect(tx.managers).not.toHaveBeenCalled();
  },
);

it('giới hạn quyền thêm và gỡ của quản trị viên, cho phép tự rời', async () => {
  expect(
    (
      await request('addManager', {
        actor: admin,
        body: { userId: outsider, role: 'admin' },
      })
    ).statusCode,
  ).toBe(403);
  expect((await request('addManager', { actor: admin })).statusCode).toBe(204);
  expect(tx.insertManager).toHaveBeenCalledExactlyOnceWith(
    id,
    outsider,
    'editor',
  );
  expect((await request('removeManager', { actor: admin })).statusCode).toBe(
    204,
  );
  expect(
    (await request('removeManager', { actor: admin, target: admin }))
      .statusCode,
  ).toBe(204);
  expect((await request('removeManager', { actor: editor })).statusCode).toBe(
    204,
  );
  expect(tx.removeManager.mock.calls).toEqual([
    [id, editor],
    [id, admin],
    [id, editor],
  ]);
});

it('chủ trang được đổi vai trò và chuyển quyền cho người đang quản lý', async () => {
  expect(
    (await request('changeManagerRole', { body: { role: 'admin' } }))
      .statusCode,
  ).toBe(204);
  expect(
    (await request('transferOwnership', { body: { userId: outsider } }))
      .statusCode,
  ).toBe(404);
  expect(
    (await request('transferOwnership', { body: { userId: owner } }))
      .statusCode,
  ).toBe(204);
  expect((await request('transferOwnership')).statusCode).toBe(204);
  expect(tx.setRole.mock.calls).toEqual([
    [id, editor, 'admin'],
    [id, owner, 'admin'],
    [id, editor, 'owner'],
  ]);
});

it('chỉ hiện id người quản lý trong danh sách và không log dữ liệu yêu cầu', async () => {
  const body = { ...samplePage, bio: 'nội dung riêng để kiểm thử' };
  const created = await request('createPageAccount', { body });
  expect(created.statusCode).toBe(201);
  expect(verifyService).toHaveBeenCalledWith(
    'gateway-test',
    expect.objectContaining({ permission: 'SYSTEM_ADMIN' }),
  );
  expect(created.json()).toEqual(publicPage);
  const profile = await request('myAccount');
  expect(profile.statusCode).toBe(200);
  expect(profile.json()).toEqual(account);
  for (const operation of [
    'addManager',
    'changeManagerRole',
    'removeManager',
    'transferOwnership',
  ] as const) {
    const response = await request(operation);
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
  }
  expect((await request('managers', { actor: editor })).json()).toEqual({
    items: managers,
  });
  store.byHandle.mockRejectedValueOnce(
    new Error(`${outsider} ${body.bio} gateway-test`),
  );
  const unavailable = await request('accountByHandle');
  expect(unavailable.statusCode).toBe(503);
  for (const value of [
    owner,
    admin,
    editor,
    outsider,
    body.bio,
    'gateway-test',
  ]) {
    expect(unavailable.body).not.toContain(value);
    expect(JSON.stringify(log.mock.calls)).not.toContain(value);
  }
});

it('dừng thử sinh lại handle theo giới hạn cấu hình khi đụng tên', async () => {
  store.findMine.mockResolvedValue(undefined);
  try {
    const generate = vi.fn(() => 'utest234567');
    await expect(
      new Accounts(store, generate, () => 3).getOrCreateMine(owner),
    ).rejects.toMatchObject({ code: 'p1.conflict' });
    expect(generate).toHaveBeenCalledTimes(3);
    expect(store.tryCreateMine).toHaveBeenCalledTimes(3);
    store.tryCreateMine
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(account);
    await expect(
      new Accounts(store, generate, () => 5).getOrCreateMine(owner),
    ).resolves.toEqual(account);
  } finally {
    store.findMine.mockResolvedValue(account);
  }
});
