import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  erasureCompletionSubjects,
  identityErasureLogged,
  identitySessionRevoked,
  identityUserErased,
} from '@ltt/contracts';
import type { ErasureLedgerEntry } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { decodeOutboxEvent } from '@ltt/service-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import {
  reconcileErasureFile,
  reconcileErasureSource,
} from '../../src/erasure-reconcile-cli.js';
import { PasswordAccounts } from '../../src/modules/credentials/application/password-accounts.js';
import { PasswordReset } from '../../src/modules/credentials/application/password-reset.js';
import type { CredentialMailMessage } from '../../src/modules/credentials/application/credential-mail.js';
import { Argon2Passwords } from '../../src/modules/credentials/infrastructure/argon2-passwords.js';
import { PgAuthThrottle } from '../../src/modules/credentials/infrastructure/pg-auth-throttle.js';
import { PgCredentialRequestLimits } from '../../src/modules/credentials/infrastructure/pg-credential-request-limits.js';
import { PgCredentials } from '../../src/modules/credentials/infrastructure/pg-credentials.js';
import { PgPasswordResets } from '../../src/modules/credentials/infrastructure/pg-password-resets.js';
import { receiveCompletion } from '../../src/modules/erasure/infrastructure/nats-completions.js';
import { runErasureRetries } from '../../src/modules/erasure/application/erasure.js';
import { createErasureHandler } from '../../src/modules/erasure/http/routes.js';
import { PgErasure } from '../../src/modules/erasure/infrastructure/pg-erasure.js';
import { PgGoogle } from '../../src/modules/google/infrastructure/pg-google.js';
import { PgMfa } from '../../src/modules/mfa/infrastructure/pg-mfa.js';
import { PgSessionRevocations } from '../../src/modules/sessions/infrastructure/pg-session-revocations.js';
import { PgSessions } from '../../src/modules/sessions/infrastructure/pg-sessions.js';

const hashKey = 'test-only-key';
const password = 'mật khẩu kiểm thử';
const resetSource = '192.0.2.10';
const policy = { minLength: 8, maxBytes: 512 };
const cleanup = new AsyncDisposableStack();
const hasher = new Argon2Passwords({
  maxConcurrent: 2,
  maxQueued: 2,
  retryAfterSeconds: 1,
});
let db: ReturnType<typeof openPostgres>;
let store: PgErasure;
let now: Date;
let passwordHash: string;

beforeAll(async () => {
  const postgres = await startPostgres();
  cleanup.defer(async () => {
    await postgres.stop();
  });
  db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 8,
    timeoutMs: 1_000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  const migrations = new URL('../../src/db/migrations/', import.meta.url);
  for (const name of (await readdir(migrations)).sort()) {
    await db.execute(
      sql.raw(await readFile(new URL(name, migrations), 'utf8')),
    );
  }
  passwordHash = await hasher.hash(password);
}, 120_000);
afterAll(() => cleanup.disposeAsync());

beforeEach(async () => {
  await db.execute(sql`TRUNCATE users CASCADE`);
  await db.execute(
    sql`TRUNCATE outbox, erased_session_revocations, auth_throttle, credential_request_limits`,
  );
  now = new Date();
  store = new PgErasure(db, hashKey, () => now);
});

async function user(platformAdmin = false) {
  const userId = randomUUID();
  const email = `${userId}@example.test`;
  await db.execute(sql`
    INSERT INTO users (id, email, password_hash, display_name, email_verified_at, platform_admin, appearance_preferences)
    VALUES (${userId}, ${email}, ${passwordHash}, 'Tên riêng', ${now}, ${platformAdmin}, '{"mode":"dark"}')
  `);
  return { userId, email, sessionId: await session(userId) };
}

async function session(userId: string, createdAt = now) {
  const id = randomUUID();
  await db.execute(sql`
    INSERT INTO sessions (id, user_id, family_id, current_hash, device, created_at, expires_at)
    VALUES (${id}, ${userId}, ${id}, sha256(${id}::text::bytea), 'Web',
      ${createdAt}, statement_timestamp() + interval '1 day')
  `);
  return id;
}

async function events() {
  const rows = await db.execute<{
    subject: string;
    envelope: unknown;
    trace: unknown;
  }>(sql`
    SELECT subject, envelope, trace FROM outbox ORDER BY id
  `);
  return rows.map(({ subject, envelope, trace }) =>
    decodeOutboxEvent(subject, envelope, trace),
  );
}

function passwordAccounts() {
  return new PasswordAccounts(new PgCredentials(db), hasher, {
    check: async () => ({ ok: true }),
    recordFailure: async () => {},
  });
}

function passwordReset() {
  const send = vi.fn(async (_message: CredentialMailMessage) => {});
  const reset = new PasswordReset(
    new PgPasswordResets(db, hashKey),
    { send },
    hasher,
    { verify: async () => true },
    new PgCredentialRequestLimits(db, hashKey),
    {
      ttlMinutes: () => 20,
      requestLimit: () => ({ maxRequests: 5, windowSeconds: 60 }),
      resendSeconds: () => 60,
      accountMaxRequests: () => 1,
      turnstileEnabled: () => false,
      password: () => policy,
    },
  );
  return { reset, send };
}

it('đòi xác thực lại, chặn quản trị viên và trả 404 nếu chưa yêu cầu xoá', async () => {
  const actor = await user();
  const admin = await user(true);
  const stale = {
    ...actor,
    sessionId: await session(
      actor.userId,
      new Date(now.getTime() - 16 * 60_000),
    ),
  };
  const handler = createErasureHandler({
    operations: {
      GET: store.state,
      POST: (who) => store.request(who, 15, 30),
      DELETE: store.cancel,
    },
    verifyService: async (token) => token,
    verifyAccess: async (token) =>
      token === 'stale' ? stale : token === 'admin' ? admin : actor,
  });
  for (const [method, access, status, code] of [
    ['POST', 'stale', 403, 'p1.reauth_required'],
    ['POST', 'admin', 409, 'p1.conflict'],
    ['DELETE', 'user', 404, 'p1.not_found'],
  ] as const) {
    const response = await handler(
      new Request('http://identity/internal/v1/identity/me/erasure', {
        method,
      }),
      'gateway',
      access,
    );
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ code });
  }
  expect(await events()).toEqual([]);
});

it('thu hồi mọi phiên, cho đăng nhập lại và huỷ mà không ghi lặp yêu cầu', async () => {
  const actor = await user();
  const second = await session(actor.userId);
  const requested = await store.request(actor, 15, 30);
  const dueAt = new Date(now.getTime() + 30 * 86_400_000).toISOString();
  expect(requested).toEqual({ status: 'pending', dueAt });
  await expect(store.state(actor)).resolves.toBe('p1.invalid_session');
  expect(
    (await events())
      .filter((event) => event.subject === identitySessionRevoked)
      .map((event) => event.envelope.entity_id)
      .sort(),
  ).toEqual([actor.sessionId, second].sort());

  const input = { email: actor.email, password, source: 'test-source' };
  const login = await passwordAccounts().verifyLogin(input, policy);
  expect(login).toMatchObject({ ok: true, userId: actor.userId });
  if (!login.ok) throw new Error('Thiếu thông tin đăng nhập.');
  const newSession = await new PgSessions(db).open(
    {
      ...login,
      device: 'Web',
      refreshHash: Buffer.alloc(32, 2),
    },
    { maxDevices: 5, ttlDays: 30, accessTtlSeconds: 600 },
    ({ sessionId }) => sessionId,
  );
  if (!newSession) throw new Error('Thiếu phiên đăng nhập lại.');
  const actorAgain = { ...actor, sessionId: newSession };
  await expect(store.state(actorAgain)).resolves.toEqual(requested);
  await expect(store.request(actorAgain, 15, 90)).resolves.toEqual(requested);
  await expect(store.cancel(actorAgain)).resolves.toEqual({
    status: 'none',
    dueAt: null,
  });
  await expect(store.cancel(actorAgain)).resolves.toBe('p1.not_found');
  expect(
    await db.execute(sql`SELECT status FROM users WHERE id = ${actor.userId}`),
  ).toEqual([{ status: 'active' }]);
  expect(
    (await events())
      .filter((event) => event.subject === identityErasureLogged)
      .map(({ envelope }) => [envelope.version, envelope.payload]),
  ).toEqual([
    [
      1,
      {
        userId: actor.userId,
        action: 'requested',
        at: now.toISOString(),
        dueAt,
      },
    ],
    [
      2,
      {
        userId: actor.userId,
        action: 'cancelled',
        at: now.toISOString(),
        dueAt,
      },
    ],
  ]);
});

it('đặt lại mật khẩu, đăng nhập và gọi DELETE để huỷ yêu cầu xoá', async () => {
  const actor = await user();
  await store.request(actor, 15, 30);
  const { reset, send } = passwordReset();
  const input = { email: actor.email, source: resetSource };
  await expect(reset.request(input)).resolves.toBe('accepted');
  await expect(reset.deliverNext()).resolves.toBe('sent');
  expect(send).toHaveBeenCalledExactlyOnceWith({
    kind: 'password_reset',
    email: actor.email,
    googleOnly: false,
    token: expect.any(String),
  });
  const mail = send.mock.lastCall?.[0];
  if (mail?.kind !== 'password_reset') throw new Error('Thiếu thư đặt lại.');
  const newPassword = 'mật khẩu kiểm thử mới';
  await expect(
    reset.confirm({
      token: mail.token,
      password: newPassword,
      source: resetSource,
    }),
  ).resolves.toEqual({ code: 'changed' });

  const login = await passwordAccounts().verifyLogin(
    { ...input, password: newPassword },
    policy,
  );
  expect(login).toMatchObject({ ok: true, userId: actor.userId });
  if (!login.ok) throw new Error('Thiếu thông tin đăng nhập.');
  const sessionId = await new PgSessions(db).open(
    { ...login, device: 'Web', refreshHash: Buffer.alloc(32, 2) },
    { maxDevices: 5, ttlDays: 30, accessTtlSeconds: 600 },
    (session) => session.sessionId,
  );
  if (!sessionId) throw new Error('Thiếu phiên đăng nhập lại.');
  const handler = createErasureHandler({
    operations: {
      GET: store.state,
      POST: (who) => store.request(who, 15, 30),
      DELETE: store.cancel,
    },
    verifyService: async (token) => token,
    verifyAccess: async () => ({ userId: actor.userId, sessionId }),
  });
  const response = await handler(
    new Request('http://identity/internal/v1/identity/me/erasure', {
      method: 'DELETE',
    }),
    'gateway',
    'user',
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'none', dueAt: null });
  expect(
    await db.execute(sql`SELECT status FROM users WHERE id = ${actor.userId}`),
  ).toEqual([{ status: 'active' }]);
});

const ownedTables = [
  'oauth_identities',
  'mfa_factors',
  'mfa_recovery_codes',
  'sessions',
  'session_reuse_alerts',
  'email_otps',
  'password_resets',
  'password_reset_requests',
  'password_changed_alerts',
] as const;

async function seedPrivateRows({
  userId,
  sessionId,
  email,
}: Awaited<ReturnType<typeof user>>) {
  const expires = new Date(now.getTime() + 60_000);
  const hash = Buffer.alloc(32, 3);
  await db.execute(
    sql`INSERT INTO oauth_identities VALUES ('google', 'old-google-subject', ${userId})`,
  );
  await db.execute(
    sql`INSERT INTO google_flows VALUES (${hash}, ${hash}, 'nonce', 'verifier', ${sessionId}, ${expires})`,
  );
  await db.execute(
    sql`INSERT INTO mfa_factors (user_id, kind, secret_enc, digits, period_seconds) VALUES (${userId}, 'totp', ${hash}, 6, 30)`,
  );
  await db.execute(
    sql`INSERT INTO mfa_recovery_codes (user_id, code_hash) VALUES (${userId}, ${hash})`,
  );
  await db.execute(
    sql`INSERT INTO session_reuse_alerts VALUES (${sessionId}, ${userId}, ${expires})`,
  );
  await db.execute(sql`INSERT INTO email_otps (user_id, issue_id, purpose, code_hash, expires_at, resend_after)
    VALUES (${userId}, ${randomUUID()}, 'verify_email', ${hash}, ${expires}, ${expires})`);
  await db.execute(sql`INSERT INTO password_resets (selector, user_id, token_hash, credential_version, expires_at)
    VALUES (${randomUUID()}, ${userId}, ${hash}, 1, ${expires})`);
  await db.execute(
    sql`INSERT INTO password_reset_requests VALUES (${userId}, 1, ${expires})`,
  );
  await db.execute(
    sql`INSERT INTO password_changed_alerts VALUES (${randomUUID()}, ${userId}, ${expires})`,
  );
  await new PgCredentialRequestLimits(db, hashKey).take('mfa-start', userId, {
    maxRequests: 1,
    windowSeconds: 60,
  });
  await new PgCredentialRequestLimits(db, hashKey).take(
    'password_reset',
    `account:${email}`,
    { maxRequests: 1, windowSeconds: 60 },
  );
  await new PgAuthThrottle(db, hashKey).increment(
    { email, source: 'test-source' },
    {
      accountChallengeFailures: 3,
      sourceChallengeFailures: 3,
      windowSeconds: 60,
      maxDelaySeconds: 60,
    },
  );
}

it('chỉ xoá tài khoản đến hạn, dọn dữ liệu và cho dùng lại email hoặc Google subject', async () => {
  const actor = await user();
  const later = await user();
  const cancelled = await user();
  await seedPrivateRows(actor);
  await store.request(actor, 15, 1);
  await store.request(later, 15, 2);
  await store.request(cancelled, 15, 1);
  await store.cancel({
    ...cancelled,
    sessionId: await session(cancelled.userId),
  });

  const loginWhilePending = await new PgGoogle(db).linked(
    'old-google-subject',
    actor.userId,
  );
  expect(loginWhilePending?.userId).toBe(actor.userId);
  const live = { ...actor, sessionId: await session(actor.userId) };
  await expect(new PgMfa(db).withSession(live, async () => true)).resolves.toBe(
    true,
  );
  const due = new Date(now.getTime() + 86_400_000);
  await expect(store.eraseDue(due, 50)).resolves.toBe(1);
  await expect(store.eraseDue(due, 50)).resolves.toBe(0);
  expect(
    await db.execute(
      sql`SELECT status FROM users WHERE id IN (${later.userId}, ${cancelled.userId}) ORDER BY status`,
    ),
  ).toEqual([{ status: 'active' }, { status: 'pending_erasure' }]);
  for (const table of ownedTables) {
    expect(
      await db.execute(
        sql`SELECT count(*)::int AS count FROM ${sql.identifier(table)} WHERE user_id = ${actor.userId}`,
      ),
      table,
    ).toEqual([{ count: 0 }]);
  }
  expect(await db.execute(sql`SELECT * FROM google_flows`)).toEqual([]);
  expect(
    await db.execute(sql`SELECT * FROM credential_request_limits`),
  ).toEqual([]);
  expect(
    await db.execute(sql`SELECT scope FROM auth_throttle ORDER BY scope`),
  ).toEqual([{ scope: 'source' }]);
  const tombstone = `erased+${actor.userId}@erased.invalid`;
  expect(
    await db.execute(
      sql`SELECT status, email, email_verified_at, password_hash, display_name, appearance_preferences FROM users WHERE id = ${actor.userId}`,
    ),
  ).toEqual([
    {
      status: 'erased',
      email: tombstone,
      email_verified_at: null,
      password_hash: null,
      display_name: 'Thành viên',
      appearance_preferences: null,
    },
  ]);
  const userEvents = (await events()).filter(
    (event) => event.envelope.entity_id === actor.userId,
  );
  expect(
    userEvents.find((event) => event.subject === identityUserErased)?.envelope,
  ).toMatchObject({ version: 1, payload: { userId: actor.userId } });
  expect(
    userEvents.filter((event) => event.subject === identityUserErased),
  ).toHaveLength(1);
  expect(userEvents.at(-1)?.envelope).toMatchObject({
    version: 2,
    payload: { userId: actor.userId, action: 'erased' },
  });
  const revocations = new PgSessionRevocations(db);
  expect(
    (await revocations.listRevocations(undefined, 50)).map(
      ({ sessionId }) => sessionId,
    ),
  ).toContain(live.sessionId);
  await expect(revocations.isRevoked(live.sessionId)).resolves.toBe(true);

  const accounts = passwordAccounts();
  const input = { email: actor.email, password, source: 'test-source' };
  const generic = await accounts.verifyLogin(
    { ...input, email: 'missing@example.test' },
    policy,
  );
  expect(generic).toMatchObject({ ok: false });
  await expect(accounts.verifyLogin(input, policy)).resolves.toEqual(generic);
  await expect(
    accounts.verifyLogin({ ...input, email: tombstone }, policy),
  ).resolves.toEqual(generic);
  const { reset, send } = passwordReset();
  for (const email of ['missing@example.test', actor.email, tombstone]) {
    await expect(reset.request({ email, source: resetSource })).resolves.toBe(
      'accepted',
    );
  }
  expect(await db.execute(sql`SELECT * FROM password_reset_requests`)).toEqual(
    [],
  );
  await expect(reset.deliverNext()).resolves.toBe('idle');
  expect(send).not.toHaveBeenCalled();

  const google = new PgGoogle(db);
  await expect(
    google.find('old-google-subject', actor.email),
  ).resolves.toBeUndefined();
  const recreated = await google.create({
    subject: 'old-google-subject',
    email: actor.email,
  });
  expect(recreated).toMatchObject({ userId: expect.any(String) });
  expect(recreated).not.toMatchObject({ userId: actor.userId });
  const registerEmail = cancelled.email;
  await store.request(
    { ...cancelled, sessionId: await session(cancelled.userId) },
    15,
    1,
  );
  await expect(store.eraseDue(due, 1)).resolves.toBe(1);
  await expect(
    accounts.register(
      { ...input, email: registerEmail, displayName: 'Mới' },
      policy,
    ),
  ).resolves.toMatchObject({ ok: true });
});

it('chia lô giới hạn giữa hai replica và phát một sự kiện cho mỗi tài khoản', async () => {
  const actors = await Promise.all(Array.from({ length: 3 }, () => user()));
  await Promise.all(actors.map((actor) => store.request(actor, 15, 1)));
  const due = new Date(now.getTime() + 86_400_000);
  const replica = new PgErasure(db, hashKey);
  await expect(
    Promise.all([store.eraseDue(due, 1), replica.eraseDue(due, 1)]),
  ).resolves.toEqual([1, 1]);
  await expect(store.eraseDue(due, 1)).resolves.toBe(1);
  const erased = (await events()).filter(
    (event) => event.subject === identityUserErased,
  );
  expect(erased.map(({ envelope }) => envelope.entity_id).sort()).toEqual(
    actors.map(({ userId }) => userId).sort(),
  );
});

it('khôi phục trạng thái từ JSONL, giữ yêu cầu mới hơn và tiếp tục số phiên bản', async () => {
  const [pending, erased, cancelled, newer] = await Promise.all(
    Array.from({ length: 4 }, () => user()),
  );
  if (!pending || !erased || !cancelled || !newer)
    throw new Error('Thiếu tài khoản thử.');
  const requestedAt = new Date(now.getTime() - 2_000).toISOString();
  const finishedAt = new Date(now.getTime() - 1_000).toISOString();
  const dueAt = new Date(now.getTime() + 86_400_000).toISOString();
  const entries: ErasureLedgerEntry[] = [pending, erased, cancelled, newer].map(
    ({ userId }) => ({
      userId,
      action: 'requested',
      at: requestedAt,
      dueAt,
    }),
  );
  entries.push(
    { userId: erased.userId, action: 'erased', at: finishedAt, dueAt },
    { userId: cancelled.userId, action: 'cancelled', at: finishedAt, dueAt },
    { userId: newer.userId, action: 'cancelled', at: finishedAt, dueAt },
  );
  await db.execute(
    sql`UPDATE users SET status = 'pending_erasure' WHERE id = ${cancelled.userId}`,
  );
  await store.request(newer, 15, 2);
  await db.execute(sql`TRUNCATE outbox`);

  const dir = await mkdtemp(join(tmpdir(), 'ltt-erasure-ledger-'));
  try {
    const file = join(dir, 'ledger.jsonl');
    await writeFile(
      file,
      entries.map((entry) => JSON.stringify(entry)).join('\n') +
        '\n{"invalid":true}\n',
    );
    await expect(reconcileErasureFile(store, file)).rejects.toThrow(
      'Dòng nhật ký không hợp lệ',
    );
    expect(await events()).toEqual([]);
    await writeFile(
      file,
      '\uFEFF' + entries.map((entry) => JSON.stringify(entry)).join('\n'),
    );
    await reconcileErasureFile(store, file);
    await reconcileErasureFile(store, file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }

  const states = await db.execute<{ id: string; status: string }>(
    sql`SELECT id, status FROM users`,
  );
  expect(new Map(states.map(({ id, status }) => [id, status]))).toEqual(
    new Map([
      [pending.userId, 'pending_erasure'],
      [erased.userId, 'erased'],
      [cancelled.userId, 'active'],
      [newer.userId, 'pending_erasure'],
    ]),
  );
  const emitted = await events();
  expect(
    emitted.filter(({ subject }) => subject === identityErasureLogged),
  ).toHaveLength(0);
  expect(
    emitted.filter(({ subject }) => subject === identityUserErased),
  ).toHaveLength(1);
  const pendingActor = { ...pending, sessionId: await session(pending.userId) };
  await expect(store.state(pendingActor)).resolves.toEqual({
    status: 'pending',
    dueAt,
  });
  await expect(store.state(pending)).resolves.toBe('p1.invalid_session');
  await store.cancel(pendingActor);
  expect((await events()).at(-1)?.envelope).toMatchObject({
    version: 2,
    payload: { action: 'cancelled' },
  });
});

it('đối soát --from-ledger khi khôi phục DB cũ hơn sự kiện xoá', async () => {
  const [erased, pending, cancelled] = await Promise.all([
    user(),
    user(),
    user(),
  ]);
  const at = new Date(now.getTime() - 2_000).toISOString();
  const finishedAt = new Date(now.getTime() - 1_000).toISOString();
  const dueAt = new Date(now.getTime() + 86_400_000).toISOString();
  const objects = new Map<string, Uint8Array>();
  function object(
    userId: string,
    version: number,
    action: ErasureLedgerEntry['action'],
    time: string,
  ) {
    objects.set(
      `ledger/${userId}/${String(version).padStart(12, '0')}-${action}.json`,
      new TextEncoder().encode(
        JSON.stringify({ userId, at: time, dueAt, action }),
      ),
    );
  }
  object(erased.userId, 40, 'erased', finishedAt);
  object(erased.userId, 39, 'requested', at);
  object(pending.userId, 24, 'requested', at);
  object(cancelled.userId, 4, 'cancelled', at);
  object(cancelled.userId, 3, 'requested', at);

  const ledger = {
    async *listKeys(prefix: string) {
      expect(prefix).toBe('ledger/');
      yield* objects.keys();
    },
    async getObject(key: string) {
      const value = objects.get(key);
      if (!value) throw new Error('Thiếu object thử.');
      return value;
    },
  };
  const getStates = async () =>
    new Map(
      (
        await db.execute<{ id: string; status: string }>(
          sql`SELECT id, status FROM users`,
        )
      ).map(({ id, status }) => [id, status]),
    );
  expect(await db.execute(sql`SELECT id FROM erasure_log`)).toEqual([]);
  expect([...(await getStates())].map(([, status]) => status)).toEqual(
    Array.from({ length: 3 }, () => 'active'),
  );

  const invalidKey = 'ledger/invalid.json';
  objects.set(invalidKey, new TextEncoder().encode('{}'));
  await expect(
    reconcileErasureSource(store, '--from-ledger', ledger),
  ).rejects.toThrow('Object nhật ký xoá không hợp lệ');
  expect(await db.execute(sql`SELECT id FROM erasure_log`)).toEqual([]);
  expect(await events()).toEqual([]);
  objects.delete(invalidKey);

  await reconcileErasureSource(store, '--from-ledger', ledger);
  await reconcileErasureSource(store, '--from-ledger', ledger);
  expect(await getStates()).toEqual(
    new Map([
      [erased.userId, 'erased'],
      [pending.userId, 'pending_erasure'],
      [cancelled.userId, 'active'],
    ]),
  );
  const pendingActor = { ...pending, sessionId: await session(pending.userId) };
  await expect(store.state(pendingActor)).resolves.toEqual({
    status: 'pending',
    dueAt,
  });
  expect(
    (await events()).filter(({ subject }) => subject === identityUserErased),
  ).toEqual([
    expect.objectContaining({
      envelope: expect.objectContaining({ entity_id: erased.userId }),
    }),
  ]);
  expect(
    (await events()).filter(({ subject }) => subject === identityErasureLogged),
  ).toEqual([]);
  await store.cancel(pendingActor);
  expect((await events()).at(-1)?.envelope).toMatchObject({
    version: 25,
    payload: { action: 'cancelled' },
  });
});

it('phát lại theo khoảng chờ và dừng khi nhận đủ báo cáo hoàn tất', async () => {
  const { userId } = await user();
  const { userId: active } = await user();
  const event = (id: string) => ({
    event_id: randomUUID(),
    entity_id: id,
    version: 1,
    payload: { userId: id },
  });
  const ignored = vi.fn();
  const complete = (
    id: string,
    service: keyof typeof erasureCompletionSubjects,
  ) =>
    receiveCompletion(
      store,
      ignored,
      event(id),
      'evt.' + erasureCompletionSubjects[service],
    );
  const emitted = async () =>
    (await events()).filter(({ subject }) => subject === identityUserErased);
  const retry = () => runErasureRetries(store, 10, 60, () => now);
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
  };

  await complete(active, 'content');
  expect(ignored).toHaveBeenCalledExactlyOnceWith();
  expect(await db.execute(sql`SELECT * FROM erasure_completions`)).toEqual([]);

  // JSONL có thể chỉ còn bản ghi xoá mà thiếu yêu cầu gốc trong bản sao lưu.
  const erasedAt = new Date(now.getTime() - 24 * 60 * 60_000);
  await store.reconcile([
    { userId, action: 'erased', at: erasedAt.toISOString(), dueAt: null },
  ]);
  expect(await emitted()).toHaveLength(1);
  expect(await retry()).toBe(0);
  advance(60 * 60_000 - 1);
  expect(await retry()).toBe(0);
  advance(1);
  expect(await retry()).toBe(1);
  expect(
    new Set((await emitted()).map(({ envelope }) => envelope.event_id)).size,
  ).toBe(2);
  expect(await retry()).toBe(0);

  await complete(userId, 'content');
  const saved = await db.execute(sql`SELECT * FROM erasure_completions`);
  expect(saved).toHaveLength(1);
  advance(60 * 60_000);
  await complete(userId, 'content');
  expect(await db.execute(sql`SELECT * FROM erasure_completions`)).toEqual(
    saved,
  );
  expect(await retry()).toBe(1);
  await complete(userId, 'community');
  advance(1440 * 60_000);
  expect(await retry()).toBe(1);
  await complete(userId, 'settings');
  await complete(userId, 'moderation');
  expect(
    await db.execute(
      sql`SELECT service FROM erasure_completions WHERE user_id = ${userId} AND service = 'notification'`,
    ),
  ).toEqual([]);
  await complete(userId, 'notification');
  advance(1440 * 60_000);
  expect(await retry()).toBe(0);
  expect(await emitted()).toHaveLength(4);
  expect(ignored).toHaveBeenCalledOnce();
});
