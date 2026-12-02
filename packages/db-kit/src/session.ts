import type { SQL } from 'drizzle-orm';

export interface DbSession {
  execute<Row extends Record<string, unknown> = Record<string, unknown>>(
    statement: SQL,
  ): Promise<readonly Row[]>;
}

export interface ServiceDatabase extends DbSession {
  transaction<T>(run: (session: DbSession) => Promise<T>): Promise<T>;
  listen(channel: string, receive: () => void): Promise<() => Promise<void>>;
  close(): Promise<void>;
}

export { sql } from 'drizzle-orm';

export type DatabaseFactory = (options: {
  connectionString: string;
  maxConnections: number;
  maxWaiting: number;
  timeoutMs: number;
  idleTimeoutMs: number;
  onConnectionError?: () => void;
}) => ServiceDatabase;
