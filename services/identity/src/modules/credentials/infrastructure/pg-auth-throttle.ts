import { createHmac } from 'node:crypto';
import { sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import type {
  AuthThrottle,
  ThrottlePolicy,
} from '../application/password-abuse-gate.js';

type Attempt = Parameters<AuthThrottle['read']>[0];

export class PgAuthThrottle implements AuthThrottle {
  readonly #database: DbSession;
  readonly #keySecret: string;

  constructor(database: DbSession, keySecret: string) {
    if (!keySecret) throw new Error('Thiếu khóa băm bộ đếm đăng nhập.');
    this.#database = database;
    this.#keySecret = keySecret;
  }

  #key(scope: 'account' | 'source', value: string) {
    return createHmac('sha256', this.#keySecret)
      .update(scope)
      .update('\0')
      .update(value)
      .digest();
  }

  async read({ email, source }: Attempt, windowSeconds: number) {
    const window = sql`make_interval(secs => ${windowSeconds}::double precision)`;
    const [row] = await this.#database.execute<{
      accountFailures: number;
      sourceFailures: number;
      retryAfterSeconds: number;
    }>(sql`
      SELECT coalesce(max(failures) FILTER (WHERE scope = 'account'), 0)
          AS "accountFailures",
        coalesce(max(failures) FILTER (WHERE scope = 'source'), 0)
          AS "sourceFailures",
        coalesce(max(greatest(0, ceil(extract(epoch FROM
          least(blocked_until, window_start + ${window}) - statement_timestamp()
        )))) FILTER (WHERE blocked_until IS NOT NULL), 0)::integer
          AS "retryAfterSeconds"
      FROM auth_throttle
      WHERE ((scope = 'account' AND key_hash = ${this.#key('account', email)})
          OR (scope = 'source' AND key_hash = ${this.#key('source', source)}))
        AND window_start > statement_timestamp() - ${window}
    `);
    if (!row) throw new Error('Không đọc được bộ đếm đăng nhập.');
    return row;
  }

  async increment({ email, source }: Attempt, policy: ThrottlePolicy) {
    const expired = sql`auth_throttle.window_start <= statement_timestamp() -
      make_interval(secs => ${policy.windowSeconds}::double precision)`;
    const failures = sql`least(auth_throttle.failures, 2147483646) + 1`;
    // Each request locks account then source, in the same order.
    await this.#database.execute(sql`
      INSERT INTO auth_throttle (scope, key_hash, window_start, failures)
      VALUES
        ('account', ${this.#key('account', email)}, statement_timestamp(), 1),
        ('source', ${this.#key('source', source)}, statement_timestamp(), 1)
      ON CONFLICT (scope, key_hash) DO UPDATE SET
        window_start = CASE WHEN ${expired} THEN excluded.window_start
          ELSE auth_throttle.window_start END,
        failures = CASE WHEN ${expired} THEN 1 ELSE ${failures} END,
        blocked_until = CASE
          WHEN ${expired} OR excluded.scope = 'account' THEN NULL
          WHEN ${failures} > ${policy.sourceChallengeFailures} THEN greatest(
            auth_throttle.blocked_until,
            statement_timestamp() + make_interval(secs => least(
              ${policy.maxDelaySeconds}::double precision,
              power(2::double precision,
                least(${failures} - ${policy.sourceChallengeFailures} - 1, 30))
            ))
          )
          ELSE auth_throttle.blocked_until
        END
    `);
  }

  async clearAccount(email: string) {
    await this.#database.execute(sql`
      DELETE FROM auth_throttle WHERE scope = 'account' AND key_hash = ${this.#key('account', email)}
    `);
  }

  async pruneExpired(windowSeconds: number, limit: number) {
    const rows = await this.#database.execute(sql`
      WITH expired AS (
        SELECT scope, key_hash
        FROM auth_throttle
        WHERE window_start <= statement_timestamp() -
          make_interval(secs => ${windowSeconds}::double precision)
        ORDER BY window_start
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      DELETE FROM auth_throttle AS throttle USING expired
      WHERE (throttle.scope, throttle.key_hash) = (expired.scope, expired.key_hash)
      RETURNING 1
    `);
    return rows.length;
  }
}
