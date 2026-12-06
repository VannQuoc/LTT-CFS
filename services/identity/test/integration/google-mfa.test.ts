import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { defaultAppearance, p1Routes, settingsRegistry } from '@ltt/contracts';
import type { SettingKey, SettingValue } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { PgDirectory } from '../../src/modules/admin/infrastructure/pg-directory.js';
import { GoogleAuth } from '../../src/modules/google/application/google.js';
import type { GoogleSchoolPolicy } from '../../src/modules/google/application/google.js';
import { PgGoogle } from '../../src/modules/google/infrastructure/pg-google.js';
import { createMfa } from '../../src/modules/mfa/infrastructure/mfa.js';
import { totp } from '../../src/modules/mfa/infrastructure/totp.js';
import { createPreferencesHandler } from '../../src/modules/preferences/http/routes.js';
import { PgPreferences } from '../../src/modules/preferences/infrastructure/pg-preferences.js';
import { PgSessions } from '../../src/modules/sessions/infrastructure/pg-sessions.js';
import { refreshTokens } from '../../src/modules/sessions/infrastructure/refresh-tokens.js';

const cleanup = new AsyncDisposableStack();
const owner = 'a4050cb7-a85e-4f61-960d-b09e41eafe09';
const email = 'owner@example.test';
const source = '192.0.2.1';
const policy = { maxDevices: 10, ttlDays: 30, accessTtlSeconds: 600 };
const setting = <K extends SettingKey>(key: K): SettingValue<K> =>
  settingsRegistry[key].default as SettingValue<K>;
let db: ReturnType<typeof openPostgres>;
let mfa: ReturnType<typeof createMfa>;
let google: GoogleAuth;
let scopes: GoogleSchoolPolicy[];
let platformEnabled: boolean;
const identity = { subject: 'google-user', email };
const exchange = vi.fn(async () => identity);
const open = vi.fn(async () => ({
  ok: true as const,
  accessToken: 'access',
  expiresInSeconds: 60,
  refreshToken: 'refresh',
  refreshExpiresAt: new Date(),
}));

beforeAll(async () => {
  const postgres = await startPostgres();
  cleanup.defer(async () => {
    await postgres.stop();
  });
  db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 8,
    timeoutMs: 1000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  for (const name of [
    '0000_users',
    '0002_sessions',
    '0003_refresh_rotation',
    '0004_email_verification',
    '0005_google_mfa',
    '0006_user_directory',
    '0007_appearance_preferences',
  ]) {
    const path = new URL(
      `../../src/db/migrations/${name}.sql`,
      import.meta.url,
    );
    await db.execute(sql.raw(await readFile(path, 'utf8')));
  }
  mfa = createMfa({
    db,
    key: Buffer.alloc(32, 42),
    limitSecret: 'test-only',
    setting,
  });
  google = new GoogleAuth(
    new PgGoogle(db),
    { authorize: (_, state) => state, exchange },
    open,
    async () => undefined,
    refreshTokens,
    {
      platformEnabled: () => platformEnabled,
      registrationEnabled: () => true,
      schools: async () => scopes,
      ttlSeconds: () => 300,
    },
  );
}, 120_000);

afterAll(() => cleanup.disposeAsync());

beforeEach(async () => {
  await db.execute(sql`TRUNCATE users, sessions, oauth_identities, google_flows,
    mfa_factors, mfa_recovery_codes, credential_request_limits, email_otps, password_resets,
    session_reuse_alerts, outbox, password_changed_alerts, password_reset_requests`);
  await db.execute(
    sql`INSERT INTO users (id, email, password_hash, platform_admin) VALUES (${owner}, ${email}, 'password-hash', true)`,
  );
  scopes = [];
  platformEnabled = true;
  exchange.mockClear();
  open.mockClear();
});

async function session(user = owner) {
  const actor = await new PgSessions(db).open(
    {
      userId: user,
      credentialVersion: 1,
      device: 'browser',
      refreshHash: randomBytes(32),
    },
    policy,
    ({ sessionId, userId }) => ({ sessionId, userId }),
  );
  if (!actor) throw new Error('Thiếu phiên kiểm thử.');
  return actor;
}

it('lưu giao diện theo tài khoản và kiểm phiên cùng danh sách preset hiện tại', async () => {
  const other = 'a4050cb7-a85e-4f61-960d-b09e41eafe10';
  await db.execute(
    sql`INSERT INTO users (id, email) VALUES (${other}, 'other@example.test')`,
  );
  const first = await session();
  const second = await session(other);
  const anotherDevice = await session();
  const actors = new Map([
    ['first', first],
    ['second', second],
    ['another', anotherDevice],
    ['wrong-owner', { userId: other, sessionId: first.sessionId }],
  ]);
  let fonts = [...setting('display.appearance.allowedFonts')];
  const handler = createPreferencesHandler({
    preferences: new PgPreferences(db),
    verifyService: async (token) =>
      token === 'trusted' ? 'gateway' : undefined,
    verifyAccess: async (token) => actors.get(token),
    allowed: () => ({
      accents: setting('display.appearance.allowedAccents'),
      fonts,
    }),
  });
  const call = (actor: string, body?: object, service = 'trusted') =>
    handler(
      new Request(
        'http://identity' + p1Routes.preferences.path,
        body
          ? {
              method: 'PUT',
              body: JSON.stringify(body),
            }
          : undefined,
      ),
      service,
      actor,
    );
  const initial = { appearance: defaultAppearance };
  expect((await call('first', undefined, 'untrusted')).status).toBe(401);
  expect((await call('wrong-owner')).status).toBe(401);
  expect(await (await call('first')).json()).toEqual(initial);
  const next = {
    appearance: {
      ...defaultAppearance,
      mode: 'dark',
      font: 'nunito',
      textSize: 'lg',
    },
  };
  expect((await call('first', { ...next, userId: other })).status).toBe(400);
  expect(
    (
      await call('first', {
        appearance: { ...next.appearance, accent: 'not-enabled' },
      })
    ).status,
  ).toBe(400);
  expect(await (await call('first', next)).json()).toEqual(next);
  expect(await (await call('another')).json()).toEqual(next);
  expect(await (await call('second')).json()).toEqual(initial);
  fonts = [defaultAppearance.font];
  expect((await call('first', next)).status).toBe(400);
  expect(await (await call('first')).json()).toEqual(next);
  await new PgDirectory(db).revokeSessions(owner);
  expect((await call('first', initial)).status).toBe(401);
  expect((await call('first')).status).toBe(401);
});

async function flow(actor?: Awaited<ReturnType<typeof session>>) {
  const started = await google.start(source, actor);
  if (started.code !== 'started')
    throw new Error('Không tạo được luồng Google.');
  return {
    state: started.url,
    browser: started.browser,
    code: 'auth-code',
    device: 'browser',
  };
}

it('từ chối state và cookie sai, dùng state đúng đúng một lần', async () => {
  const input = await flow();
  expect(await google.finish({ ...input, state: 'wrong' })).toEqual({
    code: 'invalid_google_callback',
  });
  expect(await google.finish({ ...input, browser: 'wrong' })).toEqual({
    code: 'invalid_google_callback',
  });
  expect(exchange).not.toHaveBeenCalled();
  expect(await google.finish(input)).toEqual({ code: 'ownership_required' });
  expect(await google.finish(input)).toEqual({
    code: 'invalid_google_callback',
  });
  expect(exchange).toHaveBeenCalledTimes(1);
});

it('không tự gộp email trùng và chỉ liên kết trong phiên đã khởi tạo', async () => {
  expect(await google.finish(await flow())).toEqual({
    code: 'ownership_required',
  });
  expect(open).not.toHaveBeenCalled();
  expect(await db.execute(sql`SELECT 1 FROM oauth_identities`)).toEqual([]);
  const actor = await session();
  const input = await flow(actor);
  expect(await google.finish(input, await session())).toEqual({
    code: 'invalid_google_callback',
  });
  expect(await google.finish(input, actor)).toEqual({ code: 'linked' });
  expect((await google.finish(await flow())).code).toBe('authenticated');
  expect(open).toHaveBeenCalledWith(expect.objectContaining({ userId: owner }));
});

it('kiểm lại cờ Google tại callback và mặc định tắt ở trường chưa cấu hình', async () => {
  platformEnabled = false;
  expect(await google.start(source)).toEqual({ code: 'google_disabled' });
  platformEnabled = true;
  const actor = await session();
  expect(await google.finish(await flow(actor), actor)).toEqual({
    code: 'linked',
  });
  const input = await flow();
  scopes = [{ schoolId: 'school' }];
  expect(await google.finish(input)).toEqual({
    code: 'google_school_disabled',
  });
  scopes = [{ schoolId: 'school', override: false }];
  expect(await google.finish(await flow())).toEqual({
    code: 'google_school_disabled',
  });
  expect(open).not.toHaveBeenCalled();
  scopes = [{ schoolId: 'school', override: true }];
  expect((await google.finish(await flow())).code).toBe('authenticated');
});

it('tạo tài khoản Google mới với email đã xác minh và không có mật khẩu', async () => {
  exchange.mockResolvedValueOnce({ ...identity, email: 'new@example.test' });
  expect((await google.finish(await flow())).code).toBe('authenticated');
  const [account] =
    await db.execute(sql`SELECT password_hash IS NULL AS "noPassword",
    email_verified_at IS NOT NULL AS verified FROM users WHERE email = 'new@example.test'`);
  expect(account).toEqual({ noPassword: true, verified: true });
});

function decodeBase32(value: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...value]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0'))
    .join('');
  return Buffer.from(
    bits.match(/.{8}/gu)?.map((octet) => Number.parseInt(octet, 2)) ?? [],
  );
}

it('chỉ cấp quyền thường khi chưa xác minh MFA và hạ quyền thao tác nhạy cảm khi hết hạn', async () => {
  const actor = await session();
  expect(await mfa.assurance(actor, true, false)).toBe('ordinary');
  expect(await mfa.systemAdminAssurance(actor)).toEqual({
    systemAdmin: true,
    verified: false,
  });
  const enrollment = await mfa.start(actor, false);
  if (!enrollment) throw new Error('Thiếu thiết lập TOTP.');
  const secret = decodeBase32(enrollment.secret);
  const counter = BigInt(
    Math.floor(Date.now() / 1000 / enrollment.periodSeconds),
  );
  const code = totp(secret, counter, enrollment.digits);
  expect(await mfa.confirm(await session(), code, false)).toBeUndefined();
  const confirmed = await mfa.confirm(actor, code, false);
  expect(confirmed?.recoveryCodes).toHaveLength(10);
  expect(await mfa.verify(actor, { kind: 'totp', code })).toBe(false);
  expect(await mfa.assurance(actor, false, true)).toBe('staff');
  expect(await mfa.systemAdminAssurance(actor)).toEqual({
    systemAdmin: true,
    verified: true,
  });
  expect(await mfa.assurance(await session(), true, false)).toBe('ordinary');

  const [stored] = await db.execute<{ secret: Buffer }>(
    sql`SELECT secret_enc AS secret FROM mfa_factors WHERE user_id = ${owner}`,
  );
  expect(stored?.secret.includes(secret)).toBe(false);
  const minutes = setting('auth.staffReauthMinutes');
  await db.execute(
    sql`UPDATE sessions SET mfa_verified_at = clock_timestamp() - make_interval(mins => ${minutes}) WHERE id = ${actor.sessionId}`,
  );
  expect(await mfa.assurance(actor, true, true)).toBe('reauth_required');
  expect(await mfa.assurance(actor, true, false)).toBe('staff');
  expect(await mfa.systemAdminAssurance(actor)).toEqual({
    systemAdmin: true,
    verified: false,
  });

  const [recovery] = confirmed?.recoveryCodes ?? [];
  if (!recovery) throw new Error('Thiếu mã khôi phục.');
  const proof = { kind: 'recovery', code: recovery } as const;
  const otherSession = await session();
  const results = await Promise.all([
    mfa.verify(actor, proof),
    mfa.verify(otherSession, proof),
  ]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(
    await mfa.assurance(results[0] ? actor : otherSession, true, true),
  ).toBe('staff');
  expect(await mfa.verify(actor, proof)).toBe(false);
});

it('trả trạng thái MFA mới của quản trị theo cấp khi bên gọi yêu cầu', async () => {
  await db.execute(
    sql`UPDATE users SET platform_admin = false WHERE id = ${owner}`,
  );
  const actor = await session();
  const enrollment = await mfa.start(actor, true);
  if (!enrollment) throw new Error('Thiếu thiết lập TOTP.');
  const secret = decodeBase32(enrollment.secret);
  const counter = BigInt(
    Math.floor(Date.now() / 1000 / enrollment.periodSeconds),
  );
  const code = totp(secret, counter, enrollment.digits);
  expect(await mfa.confirm(actor, code, true)).toBeDefined();
  expect(await mfa.systemAdminAssurance(actor)).toEqual({
    systemAdmin: false,
    verified: false,
  });
  expect(await mfa.systemAdminAssurance(actor, true)).toEqual({
    systemAdmin: false,
    verified: false,
    freshMfa: true,
  });
  await db.execute(
    sql`UPDATE sessions SET mfa_verified_at = NULL WHERE id = ${actor.sessionId}`,
  );
  expect(await mfa.systemAdminAssurance(actor, true)).toMatchObject({
    freshMfa: false,
  });
});

it('cấp và thu quyền lặp an toàn, đồng thời thu hồi phiên cũ', async () => {
  const directory = new PgDirectory(db);
  expect(
    await directory.setSystemAdmin(
      'a4050cb7-a85e-4f61-960d-b09e41eafe10',
      true,
    ),
  ).toBe('missing');
  expect(await directory.setSystemAdmin(owner, false)).toBe('changed');
  const ordinary = await session();
  expect(await directory.me(ordinary)).toMatchObject({ systemAdmin: false });
  expect(await directory.setSystemAdmin(owner, true)).toBe('changed');
  expect(await directory.me(ordinary)).toBeUndefined();
  const granted = await session();
  expect(await directory.setSystemAdmin(owner, true)).toBe('unchanged');
  expect(await directory.me(granted)).toMatchObject({ systemAdmin: true });
  expect(await mfa.systemAdminAssurance(granted)).toEqual({
    systemAdmin: true,
    verified: false,
  });
  expect(await directory.setSystemAdmin(owner, false)).toBe('changed');
  expect(await directory.setSystemAdmin(owner, false)).toBe('unchanged');
  expect(await mfa.systemAdminAssurance(granted)).toBeUndefined();
  expect(
    await db.execute(sql`SELECT count(*)::int AS count FROM outbox`),
  ).toEqual([{ count: 2 }]);
});
