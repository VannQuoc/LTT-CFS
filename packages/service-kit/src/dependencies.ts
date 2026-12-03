import {
  connect,
  credsAuthenticator,
  nkeyAuthenticator,
  nkeys,
} from '@nats-io/transport-node';
import { Redis } from 'ioredis';
import type { RedisOptions } from 'ioredis';
import { setTimeout as delay } from 'node:timers/promises';

type NatsOptions = {
  NATS_URL: string;
  NATS_CREDS: string | undefined;
  STARTUP_TIMEOUT_MS: number;
};

type Options = NatsOptions & {
  VALKEY_URL: string;
  VALKEY_PASSWORD: string | undefined;
};

export function createDependencies(options: Options) {
  return {
    redis: createValkeyClient(options),
    nats: createNatsConnector(options),
  };
}

export function createValkeyClient(
  options: Pick<
    Options,
    'VALKEY_URL' | 'VALKEY_PASSWORD' | 'STARTUP_TIMEOUT_MS'
  >,
  commands?: Pick<
    RedisOptions,
    | 'commandTimeout'
    | 'socketTimeout'
    | 'maxRetriesPerRequest'
    | 'autoResendUnfulfilledCommands'
  >,
) {
  // ioredis 6 lấy mật khẩu rỗng từ URL có username (redis://sample@valkey) và
  // ưu tiên nó hơn tuỳ chọn `password`, nên mật khẩu phải nằm ngay trong URL.
  const url = new URL(options.VALKEY_URL);
  if (options.VALKEY_PASSWORD) url.password = options.VALKEY_PASSWORD;
  const redis = new Redis(url.toString(), {
    lazyConnect: true,
    enableOfflineQueue: false,
    connectTimeout: options.STARTUP_TIMEOUT_MS,
    commandTimeout: options.STARTUP_TIMEOUT_MS,
    ...commands,
  });
  redis.on('error', () => {
    // Readiness handles failures, without logging potentially sensitive connection details.
  });
  return redis;
}

export function createNatsConnector(options: NatsOptions) {
  const credentials = options.NATS_CREDS;
  const encoded = credentials
    ? new TextEncoder().encode(credentials)
    : undefined;
  const seed =
    encoded && /^SU[A-Z2-7]{56}$/.test(credentials ?? '') ? encoded : undefined;
  const authenticator = seed
    ? nkeyAuthenticator(seed)
    : encoded && credsAuthenticator(encoded);
  const inboxPrefix = seed && `_INBOX.${nkeys.fromSeed(seed).getPublicKey()}`;
  return (reconnect: boolean) =>
    connect({
      servers: options.NATS_URL,
      timeout: options.STARTUP_TIMEOUT_MS,
      reconnect,
      maxReconnectAttempts: -1,
      ...(authenticator && { authenticator }),
      ...(inboxPrefix && { inboxPrefix }),
    });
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
