import { readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it } from 'vitest';
import { PasswordAccounts } from '../../src/modules/credentials/application/password-accounts.js';
import { Argon2Passwords } from '../../src/modules/credentials/infrastructure/argon2-passwords.js';
import { PgCredentials } from '../../src/modules/credentials/infrastructure/pg-credentials.js';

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
