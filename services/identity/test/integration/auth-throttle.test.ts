import { readFile } from 'node:fs/promises';
import { openPostgres, sql } from '@ltt/db-kit';
import { portOf, startPostgres } from '@ltt/testing';
import { expect, it } from 'vitest';
import { PgAuthThrottle } from '../../src/modules/credentials/infrastructure/pg-auth-throttle.js';

const policy = {
  accountChallengeFailures: 3,
  sourceChallengeFailures: 5,
  windowSeconds: 120,
  maxDelaySeconds: 8,
};

it('đếm đồng thời theo email và IP, chờ có trần và dọn theo lô', async () => {
  await using cleanup = new AsyncDisposableStack();
  const postgres = await startPostgres();
  cleanup.defer(() => postgres.stop().then(() => undefined));
  const db = openPostgres({
    connectionString: `postgres://ltt:test-only@${portOf(postgres, 5432)}/ltt`,
    maxConnections: 4,
    maxWaiting: 20,
    timeoutMs: 5_000,
    idleTimeoutMs: 10_000,
  });
  cleanup.defer(() => db.close());
  const migration = new URL(
    '../../src/db/migrations/0001_auth_throttle.sql',
    import.meta.url,
  );
  await db.execute(sql.raw(await readFile(migration, 'utf8')));
  const throttle = new PgAuthThrottle(db, 'test-only-hmac');
  const attempt = { email: 'demo@example.test', source: '192.0.2.1' };
  const differentSource = { ...attempt, source: '192.0.2.2' };
  await Promise.all(
    Array.from({ length: 12 }, () => throttle.increment(attempt, policy)),
  );
  const state = await throttle.read(attempt, policy.windowSeconds);
  expect(state).toMatchObject({ accountFailures: 12, sourceFailures: 12 });
  expect(state.retryAfterSeconds).toBeGreaterThan(0);
  expect(state.retryAfterSeconds).toBeLessThanOrEqual(policy.maxDelaySeconds);
  await expect(
    throttle.read(differentSource, policy.windowSeconds),
  ).resolves.toEqual({
    accountFailures: 12,
    sourceFailures: 0,
    retryAfterSeconds: 0,
  });
  await expect(
    throttle.read(
      { ...attempt, email: 'another@example.test' },
      policy.windowSeconds,
    ),
  ).resolves.toMatchObject({ accountFailures: 0, sourceFailures: 12 });

  await db.execute(
    sql`UPDATE auth_throttle SET window_start = now() - interval '5 minutes'`,
  );
  await expect(throttle.read(attempt, policy.windowSeconds)).resolves.toEqual({
    accountFailures: 0,
    sourceFailures: 0,
    retryAfterSeconds: 0,
  });
  await throttle.increment(attempt, policy);
  await expect(throttle.read(attempt, policy.windowSeconds)).resolves.toEqual({
    accountFailures: 1,
    sourceFailures: 1,
    retryAfterSeconds: 0,
  });
  await db.execute(
    sql`UPDATE auth_throttle SET window_start = now() - interval '5 minutes'`,
  );
  await expect(throttle.pruneExpired(policy.windowSeconds, 1)).resolves.toBe(1);
  await expect(throttle.pruneExpired(policy.windowSeconds, 10)).resolves.toBe(
    1,
  );
  await expect(throttle.pruneExpired(policy.windowSeconds, 10)).resolves.toBe(
    0,
  );
}, 120_000);
