import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { Pool } from 'pg';
import type { Notification, PoolClient, QueryResult } from 'pg';
import type { DatabaseFactory, DbSession } from './session.js';

function session(
  connection: Pick<ReturnType<typeof drizzle>, 'execute'>,
): DbSession {
  return {
    async execute<Row extends Record<string, unknown>>(statement: SQL) {
      // pg returns one result per statement for multi-statement migration SQL.
      const result = (await connection.execute(statement)) as
        QueryResult<Row> | QueryResult<Row>[];
      return Array.isArray(result) ? (result.at(-1)?.rows ?? []) : result.rows;
    },
  };
}

export const openPostgres: DatabaseFactory = (options) => {
  const pool = new Pool({
    connectionString: options.connectionString,
    max: options.maxConnections,
    connectionTimeoutMillis: options.timeoutMs,
    idleTimeoutMillis: options.idleTimeoutMs,
  });
  const reportError = () => options.onConnectionError?.();
  pool.on('error', reportError);

  function checkout() {
    if (
      pool.idleCount === 0 &&
      pool.totalCount >= options.maxConnections &&
      pool.waitingCount >= options.maxWaiting
    ) {
      throw new Error('Hàng chờ kết nối PostgreSQL đã đầy.');
    }
    return pool.connect();
  }

  async function use<T>(run: (client: PoolClient) => Promise<T>) {
    const client = await checkout();
    client.on('error', reportError);
    try {
      return await run(client);
    } finally {
      client.off('error', reportError);
      client.release();
    }
  }

  const listeners = new Set<() => void>();
  let closing: Promise<void> | undefined;
  return {
    execute: (statement) =>
      use((client) => session(drizzle({ client })).execute(statement)),
    transaction: (run) =>
      use((client) =>
        drizzle({ client }).transaction((tx) => run(session(tx))),
      ),
    async listen(channel, receive) {
      const client = await checkout();
      let released = false;
      const notify = (message: Notification) => {
        if (message.channel === channel) receive();
      };
      const release = () => {
        if (released) return;
        released = true;
        listeners.delete(release);
        client.off('notification', notify);
        client.off('error', disconnected);
        client.off('end', release);
        // A LISTEN connection is session-scoped. Discard it before reuse.
        client.release(true);
      };
      const disconnected = () => {
        release();
        reportError();
      };
      client.on('notification', notify);
      client.on('error', disconnected);
      client.on('end', release);
      listeners.add(release);
      try {
        if (closing) throw new Error('Pool PostgreSQL đang đóng.');
        await drizzle({ client }).execute(
          sql`LISTEN ${sql.identifier(channel)}`,
        );
      } catch (error) {
        release();
        throw error;
      }
      return async () => release();
    },
    close() {
      closing ??= pool.end();
      for (const release of listeners) release();
      return closing;
    },
  };
};
