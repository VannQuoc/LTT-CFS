import { connect, credsAuthenticator } from '@nats-io/transport-node';
import { Redis } from 'ioredis';
import { setTimeout as delay } from 'node:timers/promises';

type Options = {
  NATS_URL: string;
  NATS_CREDS: string | undefined;
  VALKEY_URL: string;
  VALKEY_PASSWORD: string | undefined;
  STARTUP_TIMEOUT_MS: number;
};

export function createDependencies(options: Options) {
  const redis = new Redis(options.VALKEY_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: options.STARTUP_TIMEOUT_MS,
    commandTimeout: options.STARTUP_TIMEOUT_MS,
    ...(options.VALKEY_PASSWORD && { password: options.VALKEY_PASSWORD }),
  });
  redis.on('error', () => {
    // Readiness handles failures, without logging potentially sensitive connection details.
  });
  const nats = (reconnect: boolean) =>
    connect({
      servers: options.NATS_URL,
      timeout: options.STARTUP_TIMEOUT_MS,
      reconnect,
      maxReconnectAttempts: -1,
      ...(options.NATS_CREDS && {
        authenticator: credsAuthenticator(
          new TextEncoder().encode(options.NATS_CREDS),
        ),
      }),
    });

  return { redis, nats };
}

export async function checkDependencies(
  connection: Awaited<ReturnType<typeof connect>>,
  redis: Redis,
  timeoutMs: number,
) {
  // Flush checks the NATS link without requiring account-level JetStream admin permission.
  const timer = new AbortController();
  try {
    return await Promise.race([
      Promise.all([connection.flush(), redis.ping()]).then(() => true),
      delay(timeoutMs, false, { signal: timer.signal, ref: false }),
    ]);
  } finally {
    timer.abort();
  }
}

export async function waitBetweenRuns(ms: number, signal: AbortSignal) {
  try {
    await delay(ms, undefined, { signal });
  } catch (error) {
    if (!signal.aborted) throw error;
  }
}
