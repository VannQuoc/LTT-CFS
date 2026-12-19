import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {
  identitySignupSchoolGranted,
  identityStudentVerified,
} from '@ltt/contracts';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it } from 'vitest';
import { PasswordAccounts } from '../../src/modules/credentials/application/password-accounts.js';
import { Argon2Passwords } from '../../src/modules/credentials/infrastructure/argon2-passwords.js';
import { PgCredentials } from '../../src/modules/credentials/infrastructure/pg-credentials.js';
import { PgSignupInvites } from '../../src/modules/credentials/infrastructure/pg-signup-invites.js';
import { PgEmailOtps } from '../../src/modules/credentials/infrastructure/pg-email-otps.js';

it('giới hạn mã theo người và trường, dùng đúng một lần cùng giao dịch tạo tài khoản', async () => {
  await using cleanup = new AsyncDisposableStack();
  const pg = await startPostgres();
  cleanup.defer(async () => {
    await pg.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(pg, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 8,
    timeoutMs: 1000,
    idleTimeoutMs: 10000,
  });
  cleanup.defer(() => db.close());
  for (const file of [
    '0000_users.sql',
    '0002_sessions.sql',
    '0004_email_verification.sql',
    '0006_user_directory.sql',
    '0016_signup_invites.sql',
    '0019_signup_school_grants.sql',
    '0021_academic.sql',
  ])
    await db.execute(
      sql.raw(
        await readFile(
          new URL('../../src/db/migrations/' + file, import.meta.url),
          'utf8',
        ),
      ),
    );
  const issuer = randomUUID();
  const another = randomUUID();
  await db.execute(sql`
    INSERT INTO users (id, email, email_verified_at)
    VALUES (${issuer}, 'issuer@example.test', now()), (${another}, 'other@example.test', now())
  `);
  const invites = new PgSignupInvites(db);
  const credentials = new PgCredentials(db);
  const school = randomUUID();
  const limits = { ttlHours: 2, userQuota: 1, schoolQuota: 1 };
  const link = await invites.issue(issuer, school, limits);
  expect(link.status).toBe('issued');
  if (link.status !== 'issued') throw new Error('Thiếu mã mời thử.');
  expect(await invites.issue(issuer, randomUUID(), limits)).toEqual({
    status: 'quota',
  });
  expect(await invites.issue(another, school, limits)).toEqual({
    status: 'quota',
  });
  expect(
    await credentials.createWithInvite(
      'issuer@example.test',
      'hash',
      undefined,
      link.code,
    ),
  ).toBeUndefined();
  const redeemed = await Promise.all([
    credentials.createWithInvite(
      'first@example.test',
      'hash',
      undefined,
      link.code,
    ),
    credentials.createWithInvite(
      'second@example.test',
      'hash',
      undefined,
      link.code,
    ),
  ]);
  expect(redeemed.filter(Boolean)).toHaveLength(1);
  expect(redeemed).toContain(null);
  expect(
    await credentials.createWithInvite(
      'issuer@example.test',
      'hash',
      undefined,
      link.code,
    ),
  ).toBeNull();
  const expired = await invites.issue(another, randomUUID(), limits);
  if (expired.status !== 'issued') throw new Error('Thiếu mã để thử hết hạn.');
  await db.execute(
    sql`UPDATE signup_invites SET expires_at = statement_timestamp() - interval '1 second'`,
  );
  expect(
    await credentials.createWithInvite(
      'expired@example.test',
      'hash',
      undefined,
      expired.code,
    ),
  ).toBeNull();
  expect(
    await db.execute(
      sql`SELECT email FROM users WHERE email = 'expired@example.test'`,
    ),
  ).toEqual([]);
  const targetSchool = randomUUID();
  const scoped = new PgCredentials(db, (id) => id === targetSchool);
  const otps = new PgEmailOtps(db, 'khóa-thử');
  for (const [schoolId, grants] of [
    [targetSchool, true],
    [randomUUID(), false],
  ] as const) {
    const invitation = await invites.issue(issuer, schoolId, {
      ...limits,
      userQuota: 10,
    });
    if (invitation.status !== 'issued')
      throw new Error('Thiếu mã cấp thành viên.');
    const email = `${schoolId}@example.test`;
    const userId = await scoped.createWithInvite(
      email,
      'hash',
      undefined,
      invitation.code,
      { schoolName: 'Trường', grade: 10, className: '10A1' },
    );
    if (!userId) throw new Error('Thiếu tài khoản.');
    const events = () =>
      db.execute(sql`SELECT envelope->'payload' AS payload FROM outbox
      WHERE subject = ${identitySignupSchoolGranted} AND envelope->>'entity_id' = ${userId}`);
    expect(await events()).toEqual([]);
    expect(
      await db.execute(
        sql`SELECT 1 FROM outbox WHERE subject = ${identityStudentVerified} AND envelope->>'entity_id' = ${userId}`,
      ),
    ).toEqual([]);
    const otp = await otps.issue(email, userId, {
      ttlMinutes: 5,
      resendSeconds: 60,
      maxAttempts: 5,
    });
    if (!otp) throw new Error('Thiếu OTP.');
    expect(await otps.confirm(email, otp.code, 5)).toBe(true);
    expect(await otps.confirm(email, otp.code, 5)).toBe(false);
    expect(
      await db.execute(
        sql`SELECT envelope->'payload' AS payload FROM outbox WHERE subject = ${identityStudentVerified} AND envelope->>'entity_id' = ${userId}`,
      ),
    ).toEqual([
      {
        payload: {
          userId,
          academic: { schoolName: 'Trường', grade: 10, className: '10A1' },
        },
      },
    ]);
    expect(
      await db.execute(
        sql`SELECT registration_academic FROM users WHERE id=${userId}`,
      ),
    ).toEqual([{ registration_academic: null }]);
    expect(await events()).toEqual(
      grants ? [{ payload: { userId, schoolId, issuerId: issuer } }] : [],
    );
  }
});

it('chỉ tạo một tài khoản khi hai yêu cầu đăng ký cùng email chạy đồng thời', async () => {
  await using cleanup = new AsyncDisposableStack();
  const postgres = await startPostgres();
  cleanup.defer(async () => {
    await postgres.stop();
  });
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 2,
    maxWaiting: 4,
    timeoutMs: 1_000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  const migration = new URL(
    '../../src/db/migrations/0000_users.sql',
    import.meta.url,
  );
  await db.execute(sql.raw(await readFile(migration, 'utf8')));
  const directory = new URL(
    '../../src/db/migrations/0006_user_directory.sql',
    import.meta.url,
  );
  await db.execute(sql.raw(await readFile(directory, 'utf8')));
  await db.execute(
    sql.raw(
      await readFile(
        new URL('../../src/db/migrations/0021_academic.sql', import.meta.url),
        'utf8',
      ),
    ),
  );
  const accounts = new PasswordAccounts(
    new PgCredentials(db),
    new Argon2Passwords({
      maxConcurrent: 2,
      maxQueued: 2,
      retryAfterSeconds: 1,
    }),
    {
      check: async () => ({ ok: true }),
      recordFailure: async () => {},
    },
  );
  const input = {
    email: 'Demo@Example.test',
    password: 'mật-khẩu-dùng-thử',
    displayName: 'Tên hiển thị',
    source: 'test-source',
  };
  const policy = { minLength: 8, maxBytes: 512 };
  const results = await Promise.all([
    accounts.register(input, policy),
    accounts.register({ ...input, email: ' demo@example.test ' }, policy),
  ]);
  expect(results).toEqual(
    expect.arrayContaining([
      { ok: true, userId: expect.any(String) },
      { ok: false, code: 'email_taken' },
    ]),
  );
  const success = results.find((result) => result.ok);
  expect(await db.execute(sql`SELECT email, display_name FROM users`)).toEqual([
    { email: 'demo@example.test', display_name: 'Tên hiển thị' },
  ]);
  await expect(accounts.verifyLogin(input, policy)).resolves.toEqual({
    ...success,
    credentialVersion: 1,
  });
}, 120_000);
