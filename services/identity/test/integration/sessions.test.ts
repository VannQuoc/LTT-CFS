import { readFile } from 'node:fs/promises';
import {
  identityRevocationSnapshot,
  identitySessionList,
  identitySessionRevokedEvent,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { SessionDevices } from '../../src/modules/sessions/application/session-devices.js';
import { SessionRevocations } from '../../src/modules/sessions/application/session-revocations.js';
import { Sessions } from '../../src/modules/sessions/application/sessions.js';
import { PgSessionRevocations } from '../../src/modules/sessions/infrastructure/pg-session-revocations.js';
import { PgSessions } from '../../src/modules/sessions/infrastructure/pg-sessions.js';
import { createRefreshCipher } from '../../src/modules/sessions/infrastructure/refresh-cipher.js';
import { refreshTokens } from '../../src/modules/sessions/infrastructure/refresh-tokens.js';

const userId = 'a4050cb7-a85e-4f61-960d-b09e41eafe09';
const credential = { userId, credentialVersion: 1, device: 'Firefox' };
const policy = { accessTtlSeconds: 600, maxDevices: 1, ttlDays: 30 };
const otherUserId = 'b2e1ba21-00fc-4cc2-ba77-be264fe42fb1';
const refreshPolicy = {
  accessTtlSeconds: 600,
  'auth.session.refreshGraceSeconds': 30,
};
const cleanup = new AsyncDisposableStack();
let db: ReturnType<typeof openPostgres>;
let sessions: Sessions;
let store: PgSessions;

beforeAll(async () => {
  const postgres = await startPostgres();
  cleanup.defer(async () => {
    await postgres.stop();
  });
  db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 4,
    timeoutMs: 1_000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  for (const migration of [
    '0000_users.sql',
    '0001_auth_throttle.sql',
    '0002_sessions.sql',
    '0003_refresh_rotation.sql',
    '0008_account_erasure.sql',
  ]) {
    const path = new URL(
      `../../src/db/migrations/${migration}`,
      import.meta.url,
    );
    await db.execute(sql.raw(await readFile(path, 'utf8')));
  }
  store = new PgSessions(db);
  sessions = new Sessions(
    store,
    (session) => session.sessionId,
    refreshTokens,
    createRefreshCipher(Buffer.alloc(32, 1)),
  );
}, 120_000);

afterAll(() => cleanup.disposeAsync());

beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE sessions, users, outbox, session_reuse_alerts, erasure_log, erasure_log_versions, erased_session_revocations`,
  );
  await db.execute(
    sql`INSERT INTO users (id, email) VALUES (${userId}, 'fake@example.test')`,
  );
});

async function openDevice(owner: string, device: string) {
  const result = await sessions.open(
    { ...credential, userId: owner, device },
    { ...policy, maxDevices: 10 },
  );
  if (!result.ok) throw new Error(result.code);
  return result.accessToken;
}

it('phân trang thiết bị của chủ phiên kể cả khi phiên mốc đã bị thu hồi', async () => {
  await db.execute(
    sql`INSERT INTO users (id, email) VALUES (${otherUserId}, 'other@example.test')`,
  );
  const foreign = await openDevice(otherUserId, 'Other');
  const current = await openDevice(userId, 'Current');
  const remote = await openDevice(userId, 'Remote');
  await db.execute(sql`
    UPDATE sessions SET created_at = created_at - interval '1 day' WHERE id = ${current}
  `);
  const actor = { userId, sessionId: current };
  const devices = new SessionDevices(store);
  const page = await devices.list(actor, undefined, 1);
  expect(identitySessionList.parse(page)).toMatchObject({
    items: [{ sessionId: remote, current: false }],
    nextCursor: remote,
  });
  await expect(devices.revoke(actor, foreign)).resolves.toBe(
    'session_not_found',
  );
  await expect(devices.list(actor, foreign, 1)).resolves.toEqual({
    items: [],
    nextCursor: null,
  });
  await expect(
    Promise.all([devices.revoke(actor, remote), devices.revoke(actor, remote)]),
  ).resolves.toEqual(['revoked', 'revoked']);
  await expect(devices.list(actor, remote, 1)).resolves.toMatchObject({
    items: [{ sessionId: current, current: true }],
    nextCursor: null,
  });
  const events = await db.execute(sql`SELECT envelope FROM outbox`);
  expect(
    events.map(
      ({ envelope }) => identitySessionRevokedEvent.parse(envelope).entity_id,
    ),
  ).toEqual([remote]);
  await expect(
    devices.revoke({ userId, sessionId: foreign }, remote),
  ).resolves.toBe('invalid_session');
});

it('snapshot phân trang đồng hạng, chỉ giữ cửa sổ access token và tra cứu nguồn gốc', async () => {
  const current = await openDevice(userId, 'Current');
  const first = await openDevice(userId, 'First');
  const second = await openDevice(userId, 'Second');
  const stale = await openDevice(userId, 'Stale');
  const actor = { userId, sessionId: current };
  await store.revokeDevice(actor, first);
  await store.revokeDevice(actor, second);
  await store.revokeDevice(actor, stale);
  await db.execute(sql`
    UPDATE sessions SET revoked_at = statement_timestamp() WHERE id IN (${first}, ${second})
  `);
  await db.execute(sql`
    UPDATE sessions SET revoked_at = statement_timestamp() - interval '601 seconds' WHERE id = ${stale}
  `);
  const reads = new SessionRevocations(new PgSessionRevocations(db));
  const one = identityRevocationSnapshot.parse(await reads.list(undefined, 1));
  const [item] = one.items;
  if (!item || !one.nextCursor) throw new Error('Thiếu trang tiếp theo.');
  const two = identityRevocationSnapshot.parse(
    await reads.list(
      { sessionId: item.entity_id, revokedAt: item.payload.revokedAt },
      1,
    ),
  );
  expect([item.entity_id, ...two.items.map((row) => row.entity_id)]).toEqual(
    [first, second].sort().reverse(),
  );
  expect(two.nextCursor).toBeNull();
  await expect(reads.lookup(stale)).resolves.toEqual({ revoked: true });
  await expect(reads.lookup(otherUserId)).resolves.toEqual({ revoked: true });
  await expect(reads.lookup(current)).resolves.toEqual({ revoked: false });
});

it('hoàn tác đăng xuất từ xa khi không ghi được outbox', async () => {
  const current = await openDevice(userId, 'Current');
  const remote = await openDevice(userId, 'Remote');
  const actor = { userId, sessionId: current };
  await db.execute(sql`ALTER TABLE outbox ADD CONSTRAINT broken CHECK (false)`);
  try {
    await expect(store.revokeDevice(actor, remote)).rejects.toThrow();
    expect(await store.listDevices(actor, undefined, 3)).toHaveLength(2);
    expect(await db.execute(sql`SELECT event_id FROM outbox`)).toEqual([]);
  } finally {
    await db.execute(sql`ALTER TABLE outbox DROP CONSTRAINT broken`);
  }
});

it('lưu SHA-256 và dùng hạn phiên theo cấu hình', async () => {
  const issued = await sessions.open(credential, policy);
  if (!issued.ok) throw new Error(issued.code);
  const [row] = await db.execute<{ current_hash: Buffer; ttl: boolean }>(sql`
    SELECT current_hash, expires_at - created_at = interval '720 hours' AS ttl
    FROM sessions WHERE id = ${issued.accessToken}
  `);
  expect(row).toEqual({
    current_hash: refreshTokens.hash(issued.refreshToken),
    ttl: true,
  });
  expect(issued.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  expect(issued.expiresInSeconds).toBe(600);
});

it('giữ trần thiết bị dưới đăng nhập đồng thời và ghi sự kiện cho phiên bị thay', async () => {
  const first = await sessions.open(credential, policy);
  const second = await Promise.all([
    sessions.open({ ...credential, device: 'Chrome' }, policy),
    sessions.open({ ...credential, device: 'Safari' }, policy),
  ]);
  expect(first.ok && second.every((issued) => issued.ok)).toBe(true);
  const rows = await db.execute<{ id: string; revoked_at: Date | null }>(sql`
    SELECT id, revoked_at FROM sessions ORDER BY created_at, id
  `);
  expect(rows.map(({ revoked_at }) => revoked_at !== null)).toEqual([
    true,
    true,
    false,
  ]);
  const events = await db.execute(sql`SELECT envelope FROM outbox ORDER BY id`);
  expect(
    events.map(
      ({ envelope }) => identitySessionRevokedEvent.parse(envelope).entity_id,
    ),
  ).toEqual(rows.slice(0, 2).map(({ id }) => id));
});

it('đọc lại phiên bản thông tin xác thực sau khi giao dịch đổi mật khẩu nhả khóa', async () => {
  const acquired = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const change = db.transaction(async (tx) => {
    await tx.execute(
      sql`UPDATE users SET credential_version = 2 WHERE id = ${userId}`,
    );
    acquired.resolve();
    await release.promise;
  });
  await acquired.promise;
  const login = sessions.open(credential, policy);
  release.resolve();
  await change;
  await expect(login).resolves.toEqual({
    ok: false,
    code: 'invalid_credentials',
  });
  expect(await db.execute(sql`SELECT id FROM sessions`)).toEqual([]);
  await db.execute(
    sql`UPDATE users SET status = 'locked' WHERE id = ${userId}`,
  );
  await expect(
    sessions.open({ ...credential, credentialVersion: 2 }, policy),
  ).resolves.toEqual({ ok: false, code: 'invalid_credentials' });
});

it('hoàn tác cả phiên mới lẫn thu hồi khi outbox ghi lỗi', async () => {
  const first = await sessions.open(credential, policy);
  if (!first.ok) throw new Error(first.code);
  await db.execute(sql`ALTER TABLE outbox ADD CONSTRAINT broken CHECK (false)`);
  try {
    await expect(sessions.open(credential, policy)).resolves.toEqual({
      ok: false,
      code: 'unavailable',
    });
    expect(await db.execute(sql`SELECT id, revoked_at FROM sessions`)).toEqual([
      { id: first.accessToken, revoked_at: null },
    ]);
    expect(await db.execute(sql`SELECT event_id FROM outbox`)).toEqual([]);
  } finally {
    await db.execute(sql`ALTER TABLE outbox DROP CONSTRAINT broken`);
  }
});

it('xoay một lần khi refresh đồng thời và cấp lại cùng token khi mất phản hồi', async () => {
  const opened = await sessions.open(credential, policy);
  if (!opened.ok) throw new Error(opened.code);
  const refresh = () => sessions.refresh(opened.refreshToken, refreshPolicy);
  const [first, second] = await Promise.all([refresh(), refresh()]);
  const replay = await refresh();
  if (!first.ok || !second.ok || !replay.ok)
    throw new Error('Refresh thất bại.');
  expect(first.refreshToken === opened.refreshToken).toBe(false);
  expect(second.refreshToken === first.refreshToken).toBe(true);
  expect(replay.refreshToken === first.refreshToken).toBe(true);
  expect(first.refreshExpiresAt).toEqual(opened.refreshExpiresAt);

  const [row] = await db.execute<{
    current_hash: Buffer;
    previous_hash: Buffer;
    current_token_enc: Buffer;
  }>(sql`
    SELECT current_hash, previous_hash, current_token_enc FROM sessions
  `);
  expect(row?.current_hash.equals(refreshTokens.hash(first.refreshToken))).toBe(
    true,
  );
  expect(
    row?.previous_hash.equals(refreshTokens.hash(opened.refreshToken)),
  ).toBe(true);
  expect(row?.current_token_enc.includes(Buffer.from(first.refreshToken))).toBe(
    false,
  );
});

it('dọn bản mã quá hạn, giữ bản băm để thu hồi cả họ và chỉ xếp một cảnh báo', async () => {
  const widePolicy = { ...policy, maxDevices: 3 };
  const opened = await sessions.open(credential, widePolicy);
  const familyMember = await sessions.open(credential, widePolicy);
  const independent = await sessions.open(credential, widePolicy);
  if (!opened.ok || !familyMember.ok || !independent.ok)
    throw new Error('Không mở được phiên.');
  await db.execute(sql`
    UPDATE sessions SET family_id = ${opened.accessToken} WHERE id = ${familyMember.accessToken}
  `);
  const next = await sessions.refresh(opened.refreshToken, refreshPolicy);
  if (!next.ok) throw new Error(next.code);
  expect(await store.pruneRefreshTokens(10)).toBe(0);
  await db.execute(sql`
    UPDATE sessions SET rotated_at = clock_timestamp() - interval '31 seconds',
      grace_until = clock_timestamp() - interval '1 second'
    WHERE id = ${opened.accessToken}
  `);
  expect(await store.pruneRefreshTokens(10)).toBe(1);
  expect(await store.pruneRefreshTokens(10)).toBe(0);
  const invalid = { ok: false, code: 'invalid_session' };
  const outcomes = await Promise.all([
    sessions.refresh(opened.refreshToken, refreshPolicy),
    sessions.refresh(opened.refreshToken, refreshPolicy),
  ]);
  expect(outcomes).toEqual([invalid, invalid]);
  await expect(
    sessions.refresh(next.refreshToken, refreshPolicy),
  ).resolves.toEqual(invalid);
  await expect(
    sessions.refresh(familyMember.refreshToken, refreshPolicy),
  ).resolves.toEqual(invalid);
  expect(
    (await sessions.refresh(independent.refreshToken, refreshPolicy)).ok,
  ).toBe(true);
  const events = await db.execute(sql`SELECT envelope FROM outbox`);
  expect(
    events
      .map(
        ({ envelope }) => identitySessionRevokedEvent.parse(envelope).entity_id,
      )
      .sort(),
  ).toEqual([opened.accessToken, familyMember.accessToken].sort());

  await expect(
    store.deliverReuseAlert(async () => {
      throw new Error('Mail outage');
    }, 60),
  ).resolves.toBe('retry');
  await expect(store.deliverReuseAlert(async () => {}, 60)).resolves.toBe(
    'idle',
  );
  await db.execute(
    sql`UPDATE session_reuse_alerts SET retry_after = clock_timestamp()`,
  );
  await expect(
    store.deliverReuseAlert(async (alert) => {
      expect(alert).toEqual({ userId, familyId: opened.accessToken });
    }, 60),
  ).resolves.toBe('sent');
  await expect(store.deliverReuseAlert(async () => {}, 60)).resolves.toBe(
    'idle',
  );
});

it('trả cùng lỗi cho token sai và phiên hết hạn mà không thu hồi nhầm', async () => {
  const opened = await sessions.open(credential, policy);
  if (!opened.ok) throw new Error(opened.code);
  const invalid = { ok: false, code: 'invalid_session' };
  await expect(sessions.refresh('wrong', refreshPolicy)).resolves.toEqual(
    invalid,
  );
  await expect(
    sessions.refresh(refreshTokens.create(), refreshPolicy),
  ).resolves.toEqual(invalid);
  await db.execute(sql`
    UPDATE sessions SET created_at = clock_timestamp() - interval '2 days',
      expires_at = clock_timestamp() - interval '1 day'
  `);
  await expect(
    sessions.refresh(opened.refreshToken, refreshPolicy),
  ).resolves.toEqual(invalid);
  expect(await db.execute(sql`SELECT event_id FROM outbox`)).toEqual([]);
});

it('ân hạn bằng 0 không giữ bản mã và rollback thu hồi khi không ghi được cảnh báo', async () => {
  const opened = await sessions.open(credential, policy);
  if (!opened.ok) throw new Error(opened.code);
  const noGrace = { ...refreshPolicy, 'auth.session.refreshGraceSeconds': 0 };
  expect((await sessions.refresh(opened.refreshToken, noGrace)).ok).toBe(true);
  expect(await db.execute(sql`SELECT current_token_enc FROM sessions`)).toEqual(
    [{ current_token_enc: null }],
  );
  await db.execute(
    sql`ALTER TABLE session_reuse_alerts ADD CONSTRAINT broken CHECK (false)`,
  );
  try {
    await expect(
      sessions.refresh(opened.refreshToken, noGrace),
    ).resolves.toEqual({
      ok: false,
      code: 'unavailable',
    });
    expect(await db.execute(sql`SELECT revoked_at FROM sessions`)).toEqual([
      { revoked_at: null },
    ]);
    expect(await db.execute(sql`SELECT event_id FROM outbox`)).toEqual([]);
  } finally {
    await db.execute(
      sql`ALTER TABLE session_reuse_alerts DROP CONSTRAINT broken`,
    );
  }
});
