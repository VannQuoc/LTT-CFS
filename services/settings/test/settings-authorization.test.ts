import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { permissionBit, p1Failure, settingsRoutes } from '@ltt/contracts';
import {
  accessTokenPublicJwk,
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
} from '@ltt/service-kit';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { env } from '../src/env.js';
import { ChangeSetting } from '../src/modules/settings/application/change-setting.js';
import type { SettingsStore } from '../src/modules/settings/application/ports.js';
import { registerSettingsRoutes } from '../src/modules/settings/http/routes.js';
import { createSettingsAuthorization } from '../src/modules/settings/infrastructure/authorization.js';

const actor = randomUUID();
const scopeId = randomUUID();
const schoolId = randomUUID();
const keys = generateKeyPairSync('ed25519');
const privateKey = keys.privateKey
  .export({ format: 'pem', type: 'pkcs8' })
  .toString();
const gateway = createServiceTokenSigner('gateway', privateKey);
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

function accessToken() {
  const iat = Math.floor(Date.now() / 1000);
  const header = encode({
    alg: 'EdDSA',
    typ: 'access+jwt',
    kid: accessTokenPublicJwk(keys.publicKey).kid,
  });
  const claims = encode({
    iss: 'identity',
    aud: 'ltt',
    sub: actor,
    sid: randomUUID(),
    jti: randomUUID(),
    iat,
    exp: iat + 60,
  });
  const body = header + '.' + claims;
  return (
    'Bearer ' +
    body +
    '.' +
    sign(null, Buffer.from(body), keys.privateKey).toString('base64url')
  );
}

const identity = vi.fn<(query: URLSearchParams) => Promise<Response>>();
const community = vi.fn<(query: URLSearchParams) => Promise<Response>>();
const change = vi.fn<SettingsStore['change']>();
const snapshot = vi.fn(async () => []);
const read = vi.fn(async () => ({ version: 0, values: {} }));
const batch = vi.fn(async () => []);
const savePreferences = vi.fn(async () => ({ version: 1, values: {} }));
let app: Awaited<ReturnType<typeof createServiceApp>>;

beforeEach(async () => {
  vi.resetAllMocks();
  identity.mockImplementation(async () =>
    Response.json({ systemAdmin: false, verified: false }),
  );
  change.mockImplementation(async (_address, _version, _audit, decide) => ({
    version: 1,
    override: await decide(async () => undefined),
  }));
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.hostname === 'identity') return identity(url.searchParams);
    if (url.hostname === 'community') return community(url.searchParams);
    throw new Error('Origin không xác định');
  });
  const options: ReturnType<typeof env.read> = {
    EXPORT_STORE: undefined,
    APP_ENV: 'dev',
    HTTP_HOST: '127.0.0.1',
    HTTP_PORT: 3000,
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'postgres://ltt:test-only@localhost/ltt',
    DB_POOL_MAX: 2,
    DB_POOL_MAX_WAITING: 16,
    DB_POOL_TIMEOUT_MS: 1000,
    DB_POOL_IDLE_TIMEOUT_MS: 1000,
    NATS_URL: 'nats://localhost:4222',
    NATS_CREDS: undefined,
    VALKEY_URL: 'redis://localhost:6379',
    VALKEY_PASSWORD: undefined,
    OTLP_TRACES_URL: undefined,
    STARTUP_TIMEOUT_MS: 1000,
    SHUTDOWN_TIMEOUT_MS: 1000,
    OUTBOX_BATCH_SIZE: 10,
    OUTBOX_POLL_MS: 1000,
    CONSUMER_MAX_DELIVER: 10,
    CONSUMER_RETRY_MS: 1000,
    SERVICE_SIGNING_KEY: privateKey,
    IDENTITY_ORIGIN: undefined,
    COMMUNITY_ORIGIN: undefined,
    OPERATOR_ID: randomUUID(),
    OPERATOR_TOKEN: 'test-only-operator-token-0123456789',
    SETTINGS_RECONCILE_MS: 1000,
  };
  const history = async () => [];
  app = await createServiceApp(
    {
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
      routes: (server) =>
        registerSettingsRoutes(server, {
          auth: createSettingsAuthorization(
            options,
            async () => keys.publicKey,
          ),
          store: {
            snapshot,
            history,
            historyPage: async () => ({ items: [], nextCursor: null }),
            batch,
            previewImport: vi.fn(),
            confirmImport: vi.fn(),
          },
          prefs: { read, change: savePreferences },
          useCase: new ChangeSetting({ change, history }, new Set()),
          operatorToken: options.OPERATOR_TOKEN,
          environment: 'dev',
          status: async () => [],
          syncPreferences: async () => true,
        }),
    },
    createLogger('silent'),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app?.close();
});

function grant(type: 'school' | 'club', permission = 0n, member = true) {
  community.mockImplementation(async () =>
    Response.json({
      member,
      permissions: permission.toString(),
      scope: { type, schoolId },
    }),
  );
}

const banner = settingsRoutes.platform.change.path.replace(
  ':key',
  'ops.maintenance.banner',
);
const scoped = (scope: 'school' | 'group') =>
  settingsRoutes[scope].change.path
    .replace(':scopeId', scopeId)
    .replace(':key', 'group.posts.anonymous');
const mutation = (value: unknown) => ({
  version: 0,
  mutation: { action: 'set', value },
});

function request(
  url: string,
  payload?: object,
  authorization = accessToken(),
  method: 'GET' | 'PUT' | 'POST' = payload ? 'PUT' : 'GET',
) {
  return app.server.inject({
    method,
    url,
    headers: {
      'x-service-token': gateway('settings'),
      ...(authorization && { authorization }),
    },
    ...(payload && { payload }),
  });
}

async function expectFailure(
  response: ReturnType<typeof request>,
  code: Parameters<typeof p1Failure>[0],
) {
  const result = await response;
  const problem = p1Failure(code);
  expect(result.statusCode).toBe(problem.status);
  expect(result.json()).toEqual(problem);
  expect(change).not.toHaveBeenCalled();
}

it('cho quản trị hệ thống có MFA mới ghi cấp hệ thống', async () => {
  identity.mockResolvedValueOnce(
    Response.json({ systemAdmin: true, verified: true }),
  );
  const result = await request(banner, mutation('Mới'));
  expect(result.statusCode).toBe(200);
  expect(result.json()).toEqual({
    version: 1,
    override: { value: 'Mới', locked: false },
  });
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({
      scope: 'platform',
      key: 'ops.maintenance.banner',
    }),
    0,
    expect.objectContaining({ actorId: actor }),
    expect.any(Function),
  );
});

it('yêu cầu MFA mới khi MFA của quản trị hệ thống đã cũ', async () => {
  identity.mockResolvedValueOnce(
    Response.json({ systemAdmin: true, verified: false }),
  );
  await expectFailure(request(banner, mutation('Mới')), 'p1.reauth_required');
});

it('từ chối người dùng thiếu quyền quản trị hệ thống', async () => {
  await expectFailure(request(banner, mutation('Mới')), 'p1.forbidden');
});

it.each([
  ['không hợp lệ', 'Bearer invalid'],
  ['bị thiếu', ''],
])('từ chối ghi cấp hệ thống khi bearer %s', async (_case, bearer) => {
  await expectFailure(
    request(banner, mutation('Mới'), bearer),
    'p1.invalid_session',
  );
  expect(identity).not.toHaveBeenCalled();
});

it('trả 503 khi không kết nối được Identity', async () => {
  identity.mockRejectedValueOnce(new TypeError('Không kết nối được'));
  await expectFailure(request(banner, mutation('Mới')), 'p1.unavailable');
});

it('cho phép ghi tại trường với MANAGE_SCHOOL_SETTINGS', async () => {
  grant('school', permissionBit.MANAGE_SCHOOL_SETTINGS);
  expect((await request(scoped('school'), mutation(true))).statusCode).toBe(
    200,
  );
  expect(community).toHaveBeenCalledWith(
    new URLSearchParams({
      userId: actor,
      groupId: scopeId,
      includeScope: 'true',
    }),
  );
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({ scope: 'school', scopeId, schoolId: scopeId }),
    0,
    expect.objectContaining({ actorId: actor }),
    expect.any(Function),
  );
});

it('từ chối thành viên trường thiếu MANAGE_SCHOOL_SETTINGS', async () => {
  grant('school');
  await expectFailure(
    request(scoped('school'), mutation(true)),
    'p1.forbidden',
  );
});

it('từ chối ghi cấp trường khi groupId chỉ tới nhóm', async () => {
  grant('club', permissionBit.MANAGE_SCHOOL_SETTINGS);
  await expectFailure(
    request(scoped('school'), mutation(true)),
    'p1.forbidden',
  );
});

it('từ chối ghi cấp trường khi Community trả 404', async () => {
  community.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expectFailure(
    request(scoped('school'), mutation(true)),
    'p1.forbidden',
  );
});

it('cho phép ghi tại nhóm với MANAGE_GROUP', async () => {
  grant('club', permissionBit.MANAGE_GROUP);
  expect((await request(scoped('group'), mutation(true))).statusCode).toBe(200);
  expect(change).toHaveBeenCalledWith(
    expect.objectContaining({ scope: 'group', scopeId, schoolId }),
    0,
    expect.objectContaining({ actorId: actor }),
    expect.any(Function),
  );
});

it('từ chối thành viên nhóm thiếu MANAGE_GROUP', async () => {
  grant('club');
  await expectFailure(request(scoped('group'), mutation(true)), 'p1.forbidden');
});

it.each([
  ['schoolId', 'school'],
  ['groupId', 'club'],
] as const)(
  'từ chối đọc cài đặt cá nhân với %s khi không phải thành viên',
  async (parameter, kind) => {
    grant(kind, 0n, false);
    await expectFailure(
      request(
        settingsRoutes.getPreferences.path + '?' + parameter + '=' + scopeId,
      ),
      'p1.forbidden',
    );
    expect(community).toHaveBeenCalledOnce();
    expect(snapshot).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  },
);

it.each([
  [
    'body ghi cấp nhóm',
    scoped('group'),
    { version: -1, mutation: { action: 'set', value: true } },
  ],
  ['giá trị ghi cấp nhóm', scoped('group'), mutation('sai kiểu')],
  [
    'body ghi cài đặt cá nhân',
    settingsRoutes.putPreferences.path + '?groupId=' + scopeId,
    { version: -1, values: {} },
  ],
  [
    'giá trị cài đặt cá nhân',
    settingsRoutes.putPreferences.path + '?groupId=' + scopeId,
    { version: 0, values: { 'privacy.privateAccount': 'sai kiểu' } },
  ],
  [
    'query đọc cài đặt cá nhân',
    settingsRoutes.getPreferences.path + '?groupId=invalid',
    undefined,
  ],
] as const)(
  'từ chối %s không hợp lệ trước khi gọi dịch vụ và DB',
  async (_case, url, payload) => {
    await expectFailure(request(url, payload), 'p1.invalid_request');
    expect(identity).not.toHaveBeenCalled();
    expect(community).not.toHaveBeenCalled();
    expect(snapshot).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(savePreferences).not.toHaveBeenCalled();
  },
);

it('từ chối giá trị sai trong lô trước khi gọi dịch vụ và DB', async () => {
  await expectFailure(
    request(
      settingsRoutes.platform.batch.path,
      {
        changes: [
          { key: 'ops.maintenance.banner', ...mutation('Hợp lệ') },
          { key: 'auth.google', ...mutation('sai kiểu') },
        ],
      },
      accessToken(),
      'POST',
    ),
    'p1.invalid_request',
  );
  expect(identity).not.toHaveBeenCalled();
  expect(community).not.toHaveBeenCalled();
  expect(batch).not.toHaveBeenCalled();
});

it.each(['school', 'group'] as const)(
  'kiểm tra MFA mới và quyền khi nhập YAML cấp %s',
  async (scope) => {
    const routes = settingsRoutes[scope];
    const preview = routes.importPreview.path.replace(':scopeId', scopeId);
    const confirm = routes.importConfirm.path
      .replace(':scopeId', scopeId)
      .replace(':jobId', randomUUID());
    for (const [url, payload] of [
      [preview, { yaml: 'format: 1' }],
      [confirm, { confirmed: true }],
    ] as const) {
      await expectFailure(
        request(url, payload, accessToken(), 'POST'),
        'p1.reauth_required',
      );
      expect(identity.mock.lastCall?.[0].get('includeFreshMfa')).toBe('true');
      expect(community).not.toHaveBeenCalled();
    }
    identity.mockResolvedValueOnce(
      Response.json({ systemAdmin: false, verified: false, freshMfa: true }),
    );
    community.mockResolvedValueOnce(
      Response.json({
        member: true,
        permissions: '0',
        scope: { type: scope === 'school' ? 'school' : 'club', schoolId },
      }),
    );
    await expectFailure(
      request(preview, { yaml: 'format: 1' }, accessToken(), 'POST'),
      'p1.forbidden',
    );
    expect(community).toHaveBeenCalledTimes(1);
  },
);
