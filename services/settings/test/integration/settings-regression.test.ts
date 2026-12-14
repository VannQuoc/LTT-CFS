import { createHash, randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import {
  configSections,
  featureSections,
  settingsRoutes,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ChangeSetting } from '../../src/modules/settings/application/change-setting.js';
import { definitionFor } from '../../src/modules/settings/http/registry.js';
import { registerSettingsRoutes } from '../../src/modules/settings/http/routes.js';
import { SettingsAccessError } from '../../src/modules/settings/infrastructure/authorization.js';
import { PgPreferences } from '../../src/modules/settings/infrastructure/pg-preferences.js';
import { PgSettingsStore } from '../../src/modules/settings/infrastructure/pg-settings.js';

const cleanup = new AsyncDisposableStack();
const actor = randomUUID();
const member = randomUUID();
const delegate = randomUUID();
const school = randomUUID();
const group = randomUUID();
const banner = 'ops.maintenance.banner';
const google = 'auth.google';
const anonymous = 'group.posts.anonymous';
const warning = 'safety.sensitive.warn';
const privacy = 'privacy.privateAccount';
const preferencePath = settingsRoutes.getPreferences.path;
const historyPath = settingsRoutes.platform.history.path;
const completionSubject = 'settings.user.erasure.completed.v1';
const kv = new Map<string, Awaited<ReturnType<PgPreferences['read']>>>();
const remove = vi.fn(async (userId: string) => {
  kv.delete(userId);
});
const operatorToken = 'test-only-operator-token-0123456789';
let db: ReturnType<typeof openPostgres>;
let prefs: PgPreferences;
let changes: ChangeSetting;
let app: Awaited<ReturnType<typeof createServiceApp>>;

beforeAll(async () => {
  const pg = await startPostgres();
  cleanup.defer(async () => {
    await pg.stop();
  });
  db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 16,
    timeoutMs: 5_000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  const migrations = new URL('../../src/db/migrations/', import.meta.url);
  for (const file of (await readdir(migrations))
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    await db.execute(
      sql.raw(await readFile(new URL(file, migrations), 'utf8')),
    );
  }
  const store = new PgSettingsStore(db);
  prefs = new PgPreferences(db);
  changes = new ChangeSetting(store, new Set());
  app = await createServiceApp(
    {
      initialize: async () => {},
      isReady: async () => true,
      stop: async () => {},
      close: async () => {},
      routes: (server) =>
        registerSettingsRoutes(server, {
          auth: {
            verifyService: async () => 'gateway',
            authenticate: async (authorization, admin) => {
              if (admin && authorization !== 'Bearer admin')
                throw new SettingsAccessError('p1.forbidden');
              return authorization === 'Bearer admin'
                ? actor
                : authorization === 'Bearer delegate'
                  ? delegate
                  : member;
            },
            scope: async (user, scope, id, _requestId, access) => {
              if (
                access !== 'member' &&
                ((user !== actor && user !== delegate) ||
                  id !== (scope === 'school' ? school : group))
              )
                throw new SettingsAccessError('p1.forbidden');
              return { schoolId: school, groupKind: 'club' };
            },
          },
          store,
          prefs,
          useCase: changes,
          operatorToken,
          environment: 'dev',
          status: async () => [],
          syncPreferences: (userId) =>
            prefs.sync(userId, async ({ version, values }) => {
              kv.set(userId, { version, values });
            }),
        }),
    },
    createLogger('silent'),
  );
  cleanup.defer(() => app.close());
}, 120_000);

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE import_jobs, config_values, feature_values, settings_history, outbox, user_prefs, erased_users, inbox RESTART IDENTITY`,
  );
  kv.clear();
  remove.mockClear();
});

afterAll(() => cleanup.disposeAsync(), 60_000);

type Scope = 'platform' | 'school' | 'group';

function request(
  url: string,
  payload?: object,
  user = 'admin',
  method: 'GET' | 'PUT' | 'POST' = payload ? 'PUT' : 'GET',
) {
  return app.server.inject({
    method,
    url,
    headers: { authorization: 'Bearer ' + user },
    ...(payload && { payload }),
  });
}

const path = (route: { path: string }, scope: Scope, key = '') =>
  route.path
    .replace(':scopeId', scope === 'school' ? school : group)
    .replace(':key', key);
const set = (value: unknown, locked = false) => ({
  action: 'set',
  value,
  locked,
  reason: 'kiểm thử',
  confirmed: true,
});
const write = (scope: Scope, key: string, version: number, mutation: object) =>
  request(path(settingsRoutes[scope].change, scope, key), {
    version,
    mutation,
  });
const preferences = (payload?: object, suffix = '') =>
  request(preferencePath + suffix, payload, 'member');

async function effective(scope: Scope, key: string) {
  const response = await request(path(settingsRoutes[scope].registry, scope));
  expect(response.statusCode).toBe(200);
  return response
    .json<{
      items: {
        key: string;
        effective: unknown;
        source: string;
        lockedBy: string | null;
      }[];
    }>()
    .items.find((item) => item.key === key);
}

it('cập nhật danh sách quy tắc theo trường và ghi người sửa trong lịch sử', async () => {
  const key = 'moderation.rules';
  const platform = [
    {
      id: 'platform',
      title: 'Tôn trọng',
      description: 'Ứng xử lịch sự.',
      order: 1,
      active: true,
    },
  ];
  const local = [{ ...platform[0]!, id: 'local', title: 'Giữ riêng tư' }];
  expect((await write('platform', key, 0, set(platform))).statusCode).toBe(200);
  expect(await effective('school', key)).toMatchObject({
    effective: platform,
    source: 'platform',
  });
  const change = path(settingsRoutes.school.change, 'school', key);
  expect(
    (await request(change, { version: 0, mutation: set(local) }, 'member'))
      .statusCode,
  ).toBe(403);
  expect(
    (await write('school', key, 0, set([...local, ...local]))).statusCode,
  ).toBe(400);
  expect((await write('school', key, 0, set(local))).statusCode).toBe(200);
  expect(await effective('school', key)).toMatchObject({
    effective: local,
    source: 'school',
  });
  const history = await request(
    path(settingsRoutes.school.history, 'school') + '?key=' + key,
  );
  expect(history.json()).toMatchObject({
    items: [{ actorId: actor, override: { value: local } }],
  });
});

it.each([
  ['config', 'config_values', banner, 'ban đầu', 'ghi đè'],
  ['feature', 'feature_values', google, true, false],
] as const)(
  'xung đột phiên bản %s trả 409 và giữ nguyên hàng',
  async (_layer, table, key, initial, attempted) => {
    expect((await write('platform', key, 0, set(initial))).statusCode).toBe(
      200,
    );
    const rows = () =>
      db.execute(
        sql`SELECT * FROM ${sql.identifier(table)} WHERE key = ${key}`,
      );
    const before = await rows();
    expect(before).toHaveLength(1);
    const result = await write('platform', key, 0, set(attempted));
    expect(result.statusCode).toBe(409);
    expect(result.json()).toMatchObject({
      code: 'p1.conflict',
      current: { key, version: 1, override: { value: initial, locked: false } },
    });
    expect(await rows()).toEqual(before);
  },
);

it('khoá hệ thống chặn ghi đè ở trường', async () => {
  expect(
    (await write('platform', google, 0, set(false, true))).statusCode,
  ).toBe(200);
  const result = await write('school', google, 0, set(true));
  expect(result.statusCode).toBe(409);
  expect(result.json()).toMatchObject({ code: 'p1.conflict' });
  expect(await effective('school', google)).toMatchObject({
    effective: false,
    lockedBy: 'platform',
  });
});

it('khoá hệ thống chặn ghi đè ở nhóm tại tầng lưu trữ', async () => {
  // Registry hiện chưa có khoá nào cho phép ghi tại cả hệ thống và nhóm.
  expect(
    (await write('platform', google, 0, set(false, true))).statusCode,
  ).toBe(200);
  const definition = definitionFor({ scope: 'platform', key: google });
  await expect(
    changes.execute(
      {
        ...definition,
        address: {
          ...definition.address,
          scope: 'group',
          scopeId: group,
          schoolId: school,
        },
      },
      actor,
      { action: 'set', value: true },
      0,
      randomUUID(),
    ),
  ).rejects.toMatchObject({ status: 409, code: 'parent_locked' });
  expect(
    await db.execute(
      sql`SELECT 1 FROM feature_values WHERE scope_type = 'group' AND key = ${google}`,
    ),
  ).toEqual([]);
});

it('khoá trường che giá trị nhóm và chặn ghi tiếp', async () => {
  expect((await write('group', anonymous, 0, set(true))).statusCode).toBe(200);
  expect(
    (await write('school', anonymous, 0, set(false, true))).statusCode,
  ).toBe(200);
  const result = await write('group', anonymous, 1, set(true));
  expect(result.statusCode).toBe(409);
  expect(result.json()).toMatchObject({ code: 'p1.conflict' });
  expect(await effective('group', anonymous)).toMatchObject({
    effective: false,
    source: 'school',
    lockedBy: 'school',
  });
});

it('mở khoá khôi phục ghi đè đã lưu và cho phép ghi tiếp', async () => {
  expect((await write('group', anonymous, 0, set(true))).statusCode).toBe(200);
  expect(
    (await write('school', anonymous, 0, set(false, true))).statusCode,
  ).toBe(200);
  expect(
    (await write('school', anonymous, 1, set(false, false))).statusCode,
  ).toBe(200);
  expect(await effective('group', anonymous)).toMatchObject({
    effective: true,
    source: 'group',
    lockedBy: null,
  });
  expect((await write('group', anonymous, 1, set(false))).statusCode).toBe(200);
  expect(await effective('group', anonymous)).toMatchObject({
    effective: false,
    source: 'group',
    lockedBy: null,
  });
});

it('tính giá trị hiệu lực qua bốn cấp theo phạm vi của từng khoá', async () => {
  expect(await effective('school', google)).toMatchObject({
    effective: false,
    source: 'default',
  });
  expect((await write('platform', google, 0, set(true))).statusCode).toBe(200);
  expect(await effective('platform', google)).toMatchObject({
    effective: true,
    source: 'platform',
  });
  expect(await effective('school', google)).toMatchObject({
    effective: true,
    source: 'platform',
  });
  expect((await write('school', google, 0, set(false))).statusCode).toBe(200);
  expect(await effective('school', google)).toMatchObject({
    effective: false,
    source: 'school',
  });

  expect((await write('school', anonymous, 0, set(true))).statusCode).toBe(200);
  expect(await effective('group', anonymous)).toMatchObject({
    effective: true,
    source: 'school',
  });
  expect((await write('group', anonymous, 0, set(false))).statusCode).toBe(200);
  expect(await effective('group', anonymous)).toMatchObject({
    effective: false,
    source: 'group',
  });

  const context = '?groupId=' + group;
  expect((await write('school', warning, 0, set(false))).statusCode).toBe(200);
  expect((await preferences(undefined, context)).json()).toMatchObject({
    effective: { [warning]: false },
  });
  expect(
    (await preferences({ version: 0, values: { [warning]: true } }, context))
      .statusCode,
  ).toBe(200);
  expect((await preferences(undefined, context)).json()).toMatchObject({
    effective: { [warning]: true },
  });
});

it('từ chối ngưỡng quét sai ràng buộc và hoàn tác giao dịch', async () => {
  const sensitive = 'media.scanner.sensitiveThreshold';
  const restricted = 'media.scanner.restrictedThreshold';
  expect((await write('platform', restricted, 0, set(0.8))).statusCode).toBe(
    200,
  );
  const result = await write('platform', sensitive, 0, set(0.9));
  expect(result.statusCode).toBe(400);
  expect(result.json()).toMatchObject({ code: 'p1.invalid_request' });
  for (const table of ['config_values', 'settings_history']) {
    expect(
      await db.execute(
        sql`SELECT 1 FROM ${sql.identifier(table)} WHERE key = ${sensitive}`,
      ),
    ).toEqual([]);
  }
  expect(await db.execute(sql`SELECT 1 FROM outbox`)).toHaveLength(1);
});

it('ghi lịch sử với ID tác nhân cho ghi đơn, ghi lô, hoàn tác và xoá ở các cấp', async () => {
  expect((await write('platform', banner, 0, set('đầu'))).statusCode).toBe(200);
  expect(
    (
      await request(
        settingsRoutes.platform.batch.path,
        {
          changes: [
            { key: banner, version: 1, mutation: set('sau') },
            { key: google, version: 0, mutation: set(true) },
          ],
        },
        'admin',
        'POST',
      )
    ).statusCode,
  ).toBe(200);
  expect(
    (await write('platform', banner, 2, { action: 'rollback', version: 1 }))
      .statusCode,
  ).toBe(200);
  expect(
    (await write('platform', banner, 3, { action: 'delete' })).statusCode,
  ).toBe(200);
  expect((await write('school', anonymous, 0, set(true))).statusCode).toBe(200);
  expect((await write('group', anonymous, 0, set(false))).statusCode).toBe(200);
  expect(
    await db.execute(sql`
    SELECT scope_type, key, version, actor_id FROM settings_history ORDER BY id
  `),
  ).toEqual([
    { scope_type: 'platform', key: banner, version: 1, actor_id: actor },
    { scope_type: 'platform', key: banner, version: 2, actor_id: actor },
    { scope_type: 'platform', key: google, version: 1, actor_id: actor },
    { scope_type: 'platform', key: banner, version: 3, actor_id: actor },
    { scope_type: 'platform', key: banner, version: 4, actor_id: actor },
    { scope_type: 'school', key: anonymous, version: 1, actor_id: actor },
    { scope_type: 'group', key: anonymous, version: 1, actor_id: actor },
  ]);
});

it('phân trang lịch sử ổn định khi có bản ghi mới giữa hai trang', async () => {
  for (const version of [0, 1, 2]) {
    expect(
      (await write('platform', banner, version, set(String(version))))
        .statusCode,
    ).toBe(200);
  }
  const page =
    historyPath + '?key=' + banner + '&actorId=' + actor + '&limit=2';
  const first = await request(page);
  expect(first.statusCode).toBe(200);
  expect(first.json()).toMatchObject({
    items: [
      { version: 3, actorId: actor },
      { version: 2, actorId: actor },
    ],
    nextCursor: expect.any(String),
  });
  expect((await write('platform', banner, 3, set('mới'))).statusCode).toBe(200);
  const second = await request(
    page + '&cursor=' + first.json<{ nextCursor: string }>().nextCursor,
  );
  expect(second.statusCode).toBe(200);
  expect(second.json()).toMatchObject({
    items: [{ version: 1, actorId: actor }],
    nextCursor: null,
  });
});

it('không ghi lịch sử quản trị khi người dùng đổi cài đặt cá nhân', async () => {
  expect((await write('platform', banner, 0, set('đầu'))).statusCode).toBe(200);
  const history = () =>
    db.execute(sql`SELECT * FROM settings_history ORDER BY id`);
  const before = await history();
  expect(before).toHaveLength(1);
  expect(
    (await preferences({ version: 0, values: { [privacy]: true } })).statusCode,
  ).toBe(200);
  expect(await history()).toEqual(before);
});

it('trả mặc định khi chưa có hàng cài đặt cá nhân', async () => {
  const result = await preferences();
  expect(result.statusCode).toBe(200);
  expect(result.json()).toMatchObject({
    version: 0,
    values: {},
    effective: { [privacy]: false },
    lockedBy: {},
  });
  expect(await db.execute(sql`SELECT 1 FROM user_prefs`)).toEqual([]);
});

it.each([
  ['khoá quản trị', { [banner]: 'không được phép' }],
  ['kiểu giá trị', { [privacy]: 'không phải boolean' }],
])('từ chối PUT cài đặt cá nhân sai %s', async (_case, values) => {
  const result = await preferences({ version: 0, values });
  expect(result.statusCode).toBe(400);
  expect(result.json()).toMatchObject({ code: 'p1.invalid_request' });
  expect(await prefs.read(member)).toEqual({ version: 0, values: {} });
  expect(kv.has(member)).toBe(false);
});

it('tăng phiên bản cài đặt cá nhân sau mỗi PUT hợp lệ', async () => {
  const first = await preferences({ version: 0, values: { [privacy]: true } });
  expect(first.statusCode).toBe(200);
  expect(first.json()).toMatchObject({
    version: 1,
    values: { [privacy]: true },
  });
  const second = await preferences({
    version: 1,
    values: { [privacy]: false },
  });
  expect(second.statusCode).toBe(200);
  expect(second.json()).toMatchObject({
    version: 2,
    values: { [privacy]: false },
  });
  expect(await prefs.read(member)).toEqual({
    version: 2,
    values: { [privacy]: false },
  });
});

it('bắt kịp kv_synced_version sau lần ghi KV thất bại', async () => {
  await prefs.change(member, 0, { [privacy]: true }, randomUUID());
  await expect(
    prefs.sync(member, async () => {
      throw new Error('KV gián đoạn');
    }),
  ).rejects.toThrow('KV gián đoạn');
  const versions = () =>
    db.execute(
      sql`SELECT version, kv_synced_version FROM user_prefs WHERE user_id = ${member}`,
    );
  expect(await versions()).toEqual([{ version: 1, kv_synced_version: 0 }]);
  await expect(
    prefs.sync(member, async ({ version, values }) => {
      kv.set(member, { version, values });
    }),
  ).resolves.toBe(true);
  expect(await versions()).toEqual([{ version: 1, kv_synced_version: 1 }]);
  expect(kv.get(member)).toEqual({ version: 1, values: { [privacy]: true } });
});

const erased = () => ({
  event_id: randomUUID(),
  entity_id: member,
  version: 1,
  payload: { userId: member },
});
const completions = () =>
  db.execute<{ envelope: { entity_id: string; payload: { userId: string } } }>(
    sql`SELECT envelope FROM outbox WHERE subject = ${completionSubject} ORDER BY id`,
  );

async function seedPreferences() {
  expect(
    (await preferences({ version: 0, values: { [privacy]: true } })).statusCode,
  ).toBe(200);
  expect(kv.has(member)).toBe(true);
}

it('xoá hàng cá nhân khi nhận sự kiện xoá tài khoản', async () => {
  await seedPreferences();
  await prefs.erase(erased(), remove);
  expect(
    await db.execute(sql`SELECT 1 FROM user_prefs WHERE user_id = ${member}`),
  ).toEqual([]);
});

it('xoá khoá KV khi nhận sự kiện xoá tài khoản', async () => {
  await seedPreferences();
  await prefs.erase(erased(), remove);
  expect(kv.has(member)).toBe(false);
  expect(remove).toHaveBeenCalledExactlyOnceWith(member);
});

it('đưa đúng một sự kiện hoàn tất vào outbox khi nhận yêu cầu xoá', async () => {
  await seedPreferences();
  await prefs.erase(erased(), remove);
  expect(await completions()).toMatchObject([
    { envelope: { entity_id: member, payload: { userId: member } } },
  ]);
});

it('bỏ qua hoàn toàn khi nhận lại cùng ID sự kiện xoá', async () => {
  await seedPreferences();
  const event = erased();
  await prefs.erase(event, remove);
  const before = await completions();
  await prefs.erase(event, remove);
  expect(remove).toHaveBeenCalledExactlyOnceWith(member);
  expect(await completions()).toEqual(before);
  expect(await db.execute(sql`SELECT 1 FROM inbox`)).toHaveLength(1);
});

it('xử lý an toàn sự kiện ID mới cho cùng người dùng đã xoá', async () => {
  await seedPreferences();
  const first = erased();
  const retry = erased();
  await prefs.erase(first, remove);
  await prefs.erase(retry, remove);
  expect(
    await db.execute(sql`SELECT event_id FROM inbox ORDER BY event_id`),
  ).toEqual(
    [first.event_id, retry.event_id].sort().map((event_id) => ({ event_id })),
  );
  expect(await db.execute(sql`SELECT user_id FROM erased_users`)).toEqual([
    { user_id: member },
  ]);
  expect(await db.execute(sql`SELECT 1 FROM user_prefs`)).toEqual([]);
  expect(kv.has(member)).toBe(false);
  expect(
    (await preferences({ version: 0, values: { [privacy]: true } })).statusCode,
  ).toBe(403);
  expect(await completions()).toMatchObject([
    { envelope: { entity_id: member, payload: { userId: member } } },
    { envelope: { entity_id: member, payload: { userId: member } } },
  ]);
});

it('xuất YAML với giá trị hiệu lực cho toàn bộ khoá thuộc cấp hệ thống và không chứa bí mật', async () => {
  expect(
    (await write('platform', banner, 0, set('chào: "mới"\ndòng thứ hai')))
      .statusCode,
  ).toBe(200);
  expect((await write('platform', google, 0, set(true, true))).statusCode).toBe(
    200,
  );
  expect((await write('school', anonymous, 0, set(true))).statusCode).toBe(200);
  const result = await request(settingsRoutes.platform.export.path);
  expect(result.statusCode).toBe(200);
  const { yaml } = result.json<{ yaml: string }>();
  // Khối YAML dùng khoá và giá trị kiểu JSON để không cần thêm parser.
  const [version, overridesHeader, ...lines] = yaml.trimEnd().split('\n');
  const section = lines.indexOf('effective:');
  expect(version).toBe('format: 1');
  expect(overridesHeader).toBe('overrides:');
  expect(section).toBeGreaterThan(0);
  const entries = (rows: string[]) =>
    Object.fromEntries(
      rows.map((line) => {
        const match = /^  ("[\w.]+"): (.+)$/u.exec(line);
        if (!match) throw new Error('Dòng YAML không hợp lệ: ' + line);
        const [, name, value] = match;
        return [
          JSON.parse(name ?? '') as string,
          JSON.parse(value ?? '') as unknown,
        ];
      }),
    );
  const overrides = {
    [banner]: { value: 'chào: "mới"\ndòng thứ hai', locked: false },
    [google]: { value: true, locked: true },
  };
  expect(entries(lines.slice(0, section))).toEqual(overrides);
  const registry = [...configSections, ...featureSections].flatMap(
    ({ entries }) =>
      Object.entries(entries).filter(([, setting]) =>
        setting.scopes.includes('platform'),
      ),
  );
  const expected = Object.fromEntries(
    registry.map(([key, setting]) => [
      key,
      overrides[key as keyof typeof overrides]?.value ??
        setting.forcedValues?.dev ??
        (setting.requires?.length
          ? (setting.failClosedValue ?? false)
          : setting.default),
    ]),
  );
  expect(lines.slice(section + 1)).toHaveLength(registry.length);
  expect(entries(lines.slice(section + 1))).toEqual(expected);
  expect(yaml).not.toContain(operatorToken);
});

const sensitiveThreshold = 'media.scanner.sensitiveThreshold';
const restrictedThreshold = 'media.scanner.restrictedThreshold';
const importFile = (overrides: Record<string, unknown>) =>
  JSON.stringify({
    format: 1,
    overrides: Object.fromEntries(
      Object.entries(overrides).map(([key, value]) => [
        key,
        { value, locked: false },
      ]),
    ),
  });
const preview = (yaml: string, scope: Scope = 'platform', user = 'admin') =>
  request(
    path(settingsRoutes[scope].importPreview, scope),
    { yaml },
    user,
    'POST',
  );
const confirm = (
  jobId: string,
  scope: Scope = 'platform',
  user = 'admin',
  body: { confirmed: boolean; reason?: string } = { confirmed: true },
) =>
  request(
    path(settingsRoutes[scope].importConfirm, scope).replace(':jobId', jobId),
    body,
    user,
    'POST',
  );

it('xem trước YAML vừa xuất cho diff rỗng và xác nhận không ghi lịch sử', async () => {
  expect((await write('platform', banner, 0, set('xin chao'))).statusCode).toBe(
    200,
  );
  const { yaml } = (await request(settingsRoutes.platform.export.path)).json<{
    yaml: string;
  }>();
  const result = await preview(yaml);
  expect(result.statusCode).toBe(200);
  const { jobId } = result.json<{ jobId: string }>();
  expect(result.json()).toEqual({
    jobId,
    diff: [],
    fileHash: createHash('sha256').update(yaml).digest('hex'),
  });
  expect((await confirm(jobId)).json()).toEqual({ items: [] });
  expect(await db.execute(sql`SELECT status FROM import_jobs`)).toEqual([
    { status: 'applied' },
  ]);
  expect(await db.execute(sql`SELECT 1 FROM settings_history`)).toHaveLength(1);
});

it.each([
  ['khoá không có trong registry', importFile({ 'unknown.setting': 1 }), 404],
  ['giá trị sai kiểu', importFile({ [banner]: 123 }), 400],
  [
    'giá trị vi phạm ràng buộc chéo',
    importFile({ [sensitiveThreshold]: 0.9 }),
    400,
  ],
  [
    'alias lồng nhau theo cấp số nhân',
    [
      'format: 1',
      'overrides:',
      '  ops.maintenance.banner: {value: &a [x, x, x, x, x, x, x, x], locked: false}',
      'effective:',
      '  ops.maintenance.banner: &b [*a, *a, *a, *a, *a, *a, *a, *a]',
      '  auth.google: &c [*b, *b, *b, *b, *b, *b, *b, *b]',
    ].join('\n'),
    400,
  ],
  ['thẻ tuỳ biến', 'format: 1\noverrides: !private {}', 400],
  ['khoá YAML trùng', 'format: 1\noverrides: {}\noverrides: {}', 400],
] as const)(
  'từ chối %s và không lưu bản xem trước',
  async (_label, yaml, status) => {
    expect((await preview(yaml)).statusCode).toBe(status);
    expect(await db.execute(sql`SELECT 1 FROM import_jobs`)).toEqual([]);
    expect(await db.execute(sql`SELECT 1 FROM settings_history`)).toEqual([]);
  },
);

it('kiểm tra kích thước UTF-8 theo giới hạn hệ thống hiện hành', async () => {
  const yaml = importFile({ [banner]: '\u00e9'.repeat(80) });
  const limit = 'ops.settings.importMaxBytes';
  expect((await write('platform', limit, 0, set(yaml.length))).statusCode).toBe(
    200,
  );
  expect((await preview(yaml)).statusCode).toBe(400);
  expect(await db.execute(sql`SELECT 1 FROM import_jobs`)).toEqual([]);
  expect(
    (await write('platform', limit, 1, set(Buffer.byteLength(yaml))))
      .statusCode,
  ).toBe(200);
  expect((await preview(yaml)).statusCode).toBe(200);
});

it('áp dụng giới hạn độ sâu YAML sau mỗi lần cập nhật registry', async () => {
  const yaml = importFile({
    'media.worker.blurhash': {
      previewEdge: 32,
      componentsX: 4,
      componentsY: 3,
    },
  });
  const key = 'ops.settings.importMaxDepth';
  expect((await write('platform', key, 0, set(4))).statusCode).toBe(200);
  expect((await preview(yaml)).statusCode).toBe(400);
  expect(await db.execute(sql`SELECT 1 FROM import_jobs`)).toEqual([]);
  expect((await write('platform', key, 1, set(32))).statusCode).toBe(200);
  expect((await preview(yaml)).statusCode).toBe(200);
});

it('kiểm tra cấp, người tạo và registry khi xem trước và xác nhận', async () => {
  const yaml = importFile({ [anonymous]: true });
  expect((await preview(yaml, 'platform')).statusCode).toBe(400);
  for (const scope of ['school', 'group'] as const) {
    expect((await preview(yaml, scope, 'member')).statusCode).toBe(403);
    const result = await preview(yaml, scope);
    expect(result.statusCode).toBe(200);
    const { jobId } = result.json<{ jobId: string }>();
    expect((await confirm(jobId, scope, 'member')).statusCode).toBe(403);
    expect((await confirm(jobId, scope, 'delegate')).statusCode).toBe(404);
    expect(
      (await confirm(jobId, scope === 'school' ? 'group' : 'school'))
        .statusCode,
    ).toBe(404);
    expect((await confirm(jobId, scope)).statusCode).toBe(200);
  }
});

it('kiểm tra lại khoá cấp trên khi xác nhận bản xem trước của nhóm', async () => {
  const result = await preview(importFile({ [anonymous]: true }), 'group');
  expect(result.statusCode).toBe(200);
  const { jobId } = result.json<{ jobId: string }>();
  expect(
    (await write('school', anonymous, 0, set(false, true))).statusCode,
  ).toBe(200);
  expect((await confirm(jobId, 'group')).statusCode).toBe(409);
  expect(
    await db.execute(
      sql`SELECT 1 FROM feature_values WHERE scope_type = 'group'`,
    ),
  ).toEqual([]);
  expect(
    (await preview(importFile({ [anonymous]: true }), 'group')).statusCode,
  ).toBe(409);
});

it('kiểm tra trạng thái sau cả lô và ghi lịch sử đúng một lần', async () => {
  const result = await preview(
    importFile({ [sensitiveThreshold]: 0.9, [restrictedThreshold]: 0.95 }),
  );
  expect(result.statusCode).toBe(200);
  const { jobId, diff } = result.json<{ jobId: string; diff: unknown[] }>();
  expect(diff).toHaveLength(2);
  expect((await confirm(jobId)).statusCode).toBe(400);
  expect(await db.execute(sql`SELECT 1 FROM outbox`)).toEqual([]);
  const results = await Promise.all(
    [1, 2].map(() =>
      confirm(jobId, 'platform', 'admin', {
        confirmed: true,
        reason: 'kiem thu',
      }),
    ),
  );
  expect(results.map((item) => item.statusCode).sort()).toEqual([200, 409]);
  expect(
    await db.execute(
      sql`SELECT actor_id, reason FROM settings_history ORDER BY id`,
    ),
  ).toEqual([
    { actor_id: actor, reason: 'kiem thu' },
    { actor_id: actor, reason: 'kiem thu' },
  ]);
  expect(await db.execute(sql`SELECT 1 FROM outbox`)).toHaveLength(2);
});

it('hoàn tác cả lô nếu một khoá phía sau đã đổi sau khi xem trước', async () => {
  const result = await preview(
    importFile({ [banner]: 'new', [google]: false }),
  );
  expect(result.statusCode).toBe(200);
  const { jobId } = result.json<{ jobId: string }>();
  expect((await write('platform', google, 0, set(false))).statusCode).toBe(200);
  const conflict = await confirm(jobId);
  expect(conflict.statusCode).toBe(409);
  expect(conflict.json()).toMatchObject({
    current: { key: google, version: 1 },
  });
  expect(
    await db.execute(sql`SELECT 1 FROM config_values WHERE key = ${banner}`),
  ).toEqual([]);
  expect(await db.execute(sql`SELECT 1 FROM settings_history`)).toHaveLength(1);
  expect(await db.execute(sql`SELECT 1 FROM outbox`)).toHaveLength(1);
  expect(await db.execute(sql`SELECT status FROM import_jobs`)).toEqual([
    { status: 'pending' },
  ]);
});

it('trả xung đột khi khoá liên quan đổi phạm vi giá trị hợp lệ sau khi xem trước', async () => {
  const result = await preview(importFile({ [sensitiveThreshold]: 0.8 }));
  expect(result.statusCode).toBe(200);
  const { jobId } = result.json<{ jobId: string }>();
  expect(
    (await write('platform', restrictedThreshold, 0, set(0.75))).statusCode,
  ).toBe(200);
  expect(
    (
      await confirm(jobId, 'platform', 'admin', {
        confirmed: true,
        reason: 'kiem thu',
      })
    ).statusCode,
  ).toBe(409);
  expect(await db.execute(sql`SELECT key FROM settings_history`)).toEqual([
    { key: restrictedThreshold },
  ]);
});
