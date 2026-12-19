import { readFile } from 'node:fs/promises';
import { identitySessionRevoked, settingsRegistry } from '@ltt/contracts';
import type { SettingKey, SettingValue } from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { CredentialMailMessage } from '../../src/modules/credentials/application/credential-mail.js';
import { createCredentialRecoveryHandlers } from '../../src/modules/credentials/http/credential-recovery.js';
import { Argon2Passwords } from '../../src/modules/credentials/infrastructure/argon2-passwords.js';
import { createCredentialRecovery } from '../../src/modules/credentials/infrastructure/credential-recovery.js';
import { PgSessions } from '../../src/modules/sessions/infrastructure/pg-sessions.js';
import { refreshTokens } from '../../src/modules/sessions/infrastructure/refresh-tokens.js';

const owner = 'a4050cb7-a85e-4f61-960d-b09e41eafe09';
const other = 'b2e1ba21-00fc-4cc2-ba77-be264fe42fb1';
const email = 'demo@example.test';
const source = '192.0.2.1';
const request = { email, source };
const password = 'mật-khẩu-dùng-thử';
const cleanup = new AsyncDisposableStack();
const passwords = new Argon2Passwords({
  maxConcurrent: 2,
  maxQueued: 2,
  retryAfterSeconds: 1,
});
let db: ReturnType<typeof openPostgres>;
let recovery: ReturnType<typeof createCredentialRecovery>;
let handlers: ReturnType<typeof createCredentialRecoveryHandlers>;
const send = vi.fn<(message: CredentialMailMessage) => Promise<void>>();
const verifyChallenge = vi.fn(async () => true);
let otpEnabled: boolean;
let turnstileEnabled: boolean;
const setting = <K extends SettingKey>(key: K): SettingValue<K> =>
  (key === 'auth.turnstile'
    ? turnstileEnabled
    : settingsRegistry[key].default) as SettingValue<K>;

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
  for (const name of [
    '0000_users',
    '0002_sessions',
    '0003_refresh_rotation',
    '0004_email_verification',
    '0019_signup_school_grants',
    '0021_academic',
  ]) {
    const path = new URL(
      `../../src/db/migrations/${name}.sql`,
      import.meta.url,
    );
    await db.execute(sql.raw(await readFile(path, 'utf8')));
  }
  recovery = createCredentialRecovery({
    db,
    mail: { send },
    passwords,
    challenges: { verify: verifyChallenge },
    secret: 'test-key',
    setting,
    emailOtpEnabled: async () => otpEnabled,
  });
  handlers = createCredentialRecoveryHandlers({
    ...recovery,
    verifyService: async (token) => token,
  });
}, 120_000);

afterAll(() => cleanup.disposeAsync());

beforeEach(async () => {
  await db.execute(sql`
    TRUNCATE users, sessions, session_reuse_alerts, outbox, email_otps,
      password_resets, password_reset_requests, password_changed_alerts, credential_request_limits,
      pending_signup_school_grants
  `);
  await db.execute(sql`
    INSERT INTO users (id, email, password_hash)
    VALUES (${owner}, ${email}, 'old-password-hash'), (${other}, 'other@example.test', 'other-hash')
  `);
  send.mockReset().mockResolvedValue(undefined);
  verifyChallenge.mockClear();
  otpEnabled = true;
  turnstileEnabled = false;
});

function message<K extends CredentialMailMessage['kind']>(kind: K) {
  const value = send.mock.lastCall?.[0];
  if (value?.kind !== kind) throw new Error('Thiếu thư kiểm thử.');
  return value as Extract<CredentialMailMessage, { kind: K }>;
}

function post(body: unknown) {
  return new Request('https://identity.example.test/', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

it('chỉ xác minh OTP một lần và lưu bản băm', async () => {
  const { emailVerification } = recovery;
  await expect(
    emailVerification.sendInitial({ email, userId: other }),
  ).resolves.toBe('accepted');
  expect(send).not.toHaveBeenCalled();
  await expect(
    emailVerification.sendInitial({ email, userId: owner }),
  ).resolves.toBe('accepted');
  const { code } = message('email_otp');
  expect(code).toMatch(/^\d{6}$/u);
  const [row] = await db.execute<{ hash: Buffer }>(
    sql`SELECT code_hash AS hash FROM email_otps`,
  );
  expect(row?.hash).toHaveLength(32);
  expect(row?.hash.equals(Buffer.from(code))).toBe(false);
  const results = await Promise.all([
    handlers.verifyEmail(post({ ...request, code }), 'gateway'),
    handlers.verifyEmail(post({ ...request, code }), 'gateway'),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual([204, 400]);
  expect(
    await db.execute(
      sql`SELECT email_verified_at IS NOT NULL AS verified FROM users WHERE id = ${owner}`,
    ),
  ).toEqual([{ verified: true }]);
  await emailVerification.resend(request);
  expect(send).toHaveBeenCalledTimes(1);
});

it('áp dụng cờ OTP, hết hạn, chờ gửi lại, số lượt thử và Turnstile', async () => {
  const { emailVerification } = recovery;
  otpEnabled = false;
  await emailVerification.sendInitial({ email, userId: owner });
  expect(send).not.toHaveBeenCalled();
  otpEnabled = true;
  await emailVerification.sendInitial({ email, userId: owner });
  const { code: first } = message('email_otp');
  turnstileEnabled = true;
  await expect(emailVerification.resend(request)).resolves.toBe(
    'challenge_required',
  );
  await emailVerification.resend({
    ...request,
    challengeToken: 'test-challenge',
  });
  expect(verifyChallenge).toHaveBeenCalledWith(
    'otp_resend',
    'test-challenge',
    source,
  );
  expect(send).toHaveBeenCalledTimes(1);
  await db.execute(sql`UPDATE email_otps SET expires_at = clock_timestamp()`);
  await expect(emailVerification.confirm(email, first, source)).resolves.toBe(
    'invalid_code',
  );
  await db.execute(sql`UPDATE email_otps SET resend_after = clock_timestamp()`);
  await emailVerification.resend({
    ...request,
    challengeToken: 'test-challenge',
  });
  const { code } = message('email_otp');
  expect(code).not.toBe(first);
  const wrong = code === '000000' ? '000001' : '000000';
  const attempts = setting('auth.otp.maxAttempts');
  for (let index = 0; index < attempts; index++) {
    await expect(emailVerification.confirm(email, wrong, source)).resolves.toBe(
      'invalid_code',
    );
  }
  await expect(emailVerification.confirm(email, code, source)).resolves.toBe(
    'invalid_code',
  );
  expect(await db.execute(sql`SELECT attempts FROM email_otps`)).toEqual([
    { attempts },
  ]);
});

it('vô hiệu OTP khi gửi lỗi và có thể xin mã khác sau thời gian chờ', async () => {
  send.mockRejectedValueOnce(new Error('Lỗi nhà cung cấp'));
  const { emailVerification } = recovery;
  await expect(
    emailVerification.sendInitial({ email, userId: owner }),
  ).resolves.toBe('unavailable');
  const { code } = message('email_otp');
  await expect(emailVerification.confirm(email, code, source)).resolves.toBe(
    'invalid_code',
  );
  await db.execute(sql`UPDATE email_otps SET resend_after = clock_timestamp()`);
  await expect(emailVerification.resend(request)).resolves.toBe('accepted');
  await expect(
    emailVerification.confirm(email, message('email_otp').code, source),
  ).resolves.toBe('verified');
});

it('trả yêu cầu reset giống nhau kể cả lỗi gửi, và kiểm bên gọi/Turnstile', async () => {
  turnstileEnabled = true;
  const { requestPasswordReset } = handlers;
  expect((await requestPasswordReset(post(request), 'realtime')).status).toBe(
    401,
  );
  expect((await requestPasswordReset(post(request), 'gateway')).status).toBe(
    403,
  );
  const input = { ...request, challengeToken: 'test-challenge' };
  const known = await requestPasswordReset(post(input), 'gateway');
  const unknown = await requestPasswordReset(
    post({ ...input, email: 'missing@example.test' }),
    'gateway',
  );
  expect(verifyChallenge).toHaveBeenCalledWith(
    'password_reset',
    'test-challenge',
    source,
  );
  expect(known.status).toBe(202);
  expect(unknown.status).toBe(known.status);
  expect(await unknown.json()).toEqual(await known.json());
  expect(known.headers.get('referrer-policy')).toBe('no-referrer');
  expect([...unknown.headers]).toEqual([...known.headers]);
  expect(send).not.toHaveBeenCalled();
  send.mockRejectedValueOnce(new Error('Lỗi nhà cung cấp'));
  await expect(recovery.passwordReset.deliverNext()).resolves.toBe(
    'unavailable',
  );
  const { token } = message('password_reset');
  expect(
    (
      await handlers.confirmPasswordReset(
        post({ token, password, source }),
        'gateway',
      )
    ).status,
  ).toBe(400);
  await expect(recovery.passwordReset.deliverNext()).resolves.toBe('idle');
});

it('trả cùng phản hồi xin OTP trước khi gửi thư cho địa chỉ đã đăng ký', async () => {
  const jobs: Array<() => Promise<unknown>> = [];
  const { resendOtp } = createCredentialRecoveryHandlers({
    ...recovery,
    verifyService: async (token) => token,
    scheduleOtp: (send) => jobs.push(send),
  });
  const known = await resendOtp(post(request), 'gateway');
  const unknown = await resendOtp(
    post({ ...request, email: 'missing@example.test' }),
    'gateway',
  );
  expect(known.status).toBe(202);
  expect(unknown.status).toBe(known.status);
  expect(await unknown.json()).toEqual(await known.json());
  expect(send).not.toHaveBeenCalled();

  send.mockRejectedValueOnce(new Error('Lỗi nhà cung cấp'));
  expect(jobs).toHaveLength(2);
  await expect(jobs[0]?.()).resolves.toBe('unavailable');
  await expect(jobs[1]?.()).resolves.toBe('accepted');
  expect(send).toHaveBeenCalledTimes(1);
});

it('tài khoản Google được đặt mật khẩu lần đầu và link hết hạn không còn dùng được', async () => {
  await db.execute(
    sql`UPDATE users SET email_verified_at = clock_timestamp(), password_hash = NULL WHERE id = ${owner}`,
  );
  await recovery.passwordReset.request(request);
  await expect(recovery.passwordReset.deliverNext()).resolves.toBe('sent');
  const { token, googleOnly } = message('password_reset');
  expect(googleOnly).toBe(true);
  const [row] = await db.execute<{ hash: Buffer }>(
    sql`SELECT token_hash AS hash FROM password_resets`,
  );
  expect(row?.hash).toHaveLength(32);
  expect(row?.hash.equals(Buffer.from(token))).toBe(false);
  await db.execute(
    sql`UPDATE password_resets SET expires_at = clock_timestamp()`,
  );
  await expect(
    recovery.passwordReset.confirm({ token, password, source }),
  ).resolves.toEqual({ code: 'invalid_reset_token' });
  await db.execute(
    sql`UPDATE credential_request_limits SET expires_at = clock_timestamp()`,
  );
  await recovery.passwordReset.request(request);
  await recovery.passwordReset.deliverNext();
  const fresh = message('password_reset').token;
  await expect(
    recovery.passwordReset.confirm({ token: fresh, password, source }),
  ).resolves.toEqual({ code: 'changed' });
});

it('hai yêu cầu cùng link chỉ đổi một lần, thu hồi mọi phiên chủ tài khoản và xếp cảnh báo', async () => {
  const sessions = new PgSessions(db);
  async function open(userId: string, device: string) {
    return sessions.open(
      {
        userId,
        credentialVersion: 1,
        device,
        refreshHash: refreshTokens.hash(refreshTokens.create()),
      },
      { maxDevices: 5, ttlDays: 30, accessTtlSeconds: 600 },
      ({ sessionId }) => sessionId,
    );
  }
  const ids = await Promise.all([open(owner, 'one'), open(owner, 'two')]);
  const foreign = await open(other, 'foreign');
  await recovery.passwordReset.request(request);
  await recovery.passwordReset.deliverNext();
  const { token } = message('password_reset');
  await db.execute(
    sql`UPDATE credential_request_limits SET expires_at = clock_timestamp()`,
  );
  await recovery.passwordReset.request(request);
  await recovery.passwordReset.deliverNext();
  const laterToken = message('password_reset').token;
  expect(laterToken).not.toBe(token);
  const confirm = () =>
    handlers.confirmPasswordReset(post({ token, password, source }), 'gateway');
  const results = await Promise.all([confirm(), confirm()]);
  expect(results.map((result) => result.status).sort()).toEqual([204, 400]);
  expect((await confirm()).status).toBe(400);
  expect(
    (
      await handlers.confirmPasswordReset(
        post({ token: laterToken, password, source }),
        'gateway',
      )
    ).status,
  ).toBe(400);
  const [updated] = await db.execute<{ version: number; hash: string }>(sql`
    SELECT credential_version AS version, password_hash AS hash FROM users WHERE id = ${owner}
  `);
  expect(updated?.version).toBe(2);
  await expect(passwords.verify(updated?.hash, password)).resolves.toBe(true);
  expect(await open(owner, 'stale')).toBeUndefined();
  const active = await db.execute(
    sql`SELECT id FROM sessions WHERE revoked_at IS NULL`,
  );
  expect(active).toEqual([{ id: foreign }]);
  const events = await db.execute<{ id: string; subject: string }>(sql`
    SELECT envelope ->> 'entity_id' AS id, subject FROM outbox
  `);
  expect(events).toHaveLength(2);
  expect(events).toEqual(
    expect.arrayContaining(
      ids.map((id) => ({ id, subject: identitySessionRevoked })),
    ),
  );
  expect(send).toHaveBeenCalledTimes(2);
  send.mockRejectedValueOnce(new Error('Lỗi gửi cảnh báo'));
  await expect(recovery.deliverChangedAlert()).resolves.toBe('retry');
  const { deliveryId } = message('password_changed');
  await db.execute(
    sql`UPDATE password_changed_alerts SET retry_after = clock_timestamp()`,
  );
  await expect(recovery.deliverChangedAlert()).resolves.toBe('sent');
  expect(message('password_changed')).toMatchObject({ email, deliveryId });
  await expect(recovery.deliverChangedAlert()).resolves.toBe('idle');
});

it('giữ mật khẩu, link và phiên khi ghi sự kiện thu hồi thất bại', async () => {
  const sessions = new PgSessions(db);
  const sessionId = await sessions.open(
    {
      userId: owner,
      credentialVersion: 1,
      device: 'web',
      refreshHash: refreshTokens.hash(refreshTokens.create()),
    },
    { maxDevices: 5, ttlDays: 30, accessTtlSeconds: 600 },
    (session) => session.sessionId,
  );
  await recovery.passwordReset.request(request);
  await recovery.passwordReset.deliverNext();
  const { token } = message('password_reset');
  const confirm = () =>
    handlers.confirmPasswordReset(post({ token, password, source }), 'gateway');
  await db.execute(sql`
    ALTER TABLE outbox ADD CONSTRAINT reject_revocation_in_test
    CHECK (subject <> 'identity.session.revoked.v1')
  `);
  try {
    expect((await confirm()).status).toBe(503);
    expect(
      await db.execute(sql`
      SELECT credential_version AS version, password_hash AS hash FROM users WHERE id = ${owner}
    `),
    ).toEqual([{ version: 1, hash: 'old-password-hash' }]);
    expect(
      await db.execute(sql`SELECT id FROM sessions WHERE revoked_at IS NULL`),
    ).toEqual([{ id: sessionId }]);
    await expect(recovery.deliverChangedAlert()).resolves.toBe('idle');
  } finally {
    await db.execute(
      sql`ALTER TABLE outbox DROP CONSTRAINT reject_revocation_in_test`,
    );
  }
  expect((await confirm()).status).toBe(204);
});
