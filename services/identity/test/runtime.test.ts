import { generateKeyPairSync } from 'node:crypto';
import type { ServiceDatabase } from '@ltt/db-kit';
import {
  createLogger,
  createServiceApp,
  createServiceTokenSigner,
} from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createIdentityService } from '../src/app.module.js';
import type { env } from '../src/env.js';

const broker = vi.hoisted(() => ({
  key: undefined as import('node:crypto').KeyObject | undefined,
  close: vi.fn(async () => {}),
  runConsumer: vi.fn(async () => {}),
}));

vi.mock('@ltt/service-kit', async (importOriginal) => {
  const kit = await importOriginal<typeof import('@ltt/service-kit')>();
  return {
    ...kit,
    createNatsConnector: () => async () => ({
      isClosed: () => false,
      close: broker.close,
    }),
    runDurableConsumer: broker.runConsumer,
    createEventPublisher: () => async () => {},
    openNatsServiceTokenKeys: async () => async () => broker.key,
    NatsSettingsTransport: class {
      async connect() {
        return [];
      }
    },
  };
});

it('kiểm probe và quyền token dịch vụ trên tuyến nội bộ Identity', async () => {
  const signing = generateKeyPairSync('ed25519');
  broker.key = signing.publicKey;
  const pem = signing.privateKey
    .export({ format: 'pem', type: 'pkcs8' })
    .toString();
  const options: ReturnType<typeof env.read> = {
    APP_ENV: 'staging',
    EXPORT_STORE: undefined,
    MEDIA_ERASURE_ENABLED: undefined,
    CAMPUS_ENABLED: undefined,
    MESSAGING_ENABLED: undefined,
    HTTP_HOST: '127.0.0.1',
    HTTP_PORT: 3000,
    LOG_LEVEL: 'silent',
    STARTUP_TIMEOUT_MS: 1000,
    SHUTDOWN_TIMEOUT_MS: 1000,
    DATABASE_URL: 'postgres://fixture@localhost/identity',
    DB_POOL_MAX: 2,
    DB_POOL_MAX_WAITING: 2,
    DB_POOL_TIMEOUT_MS: 1000,
    DB_POOL_IDLE_TIMEOUT_MS: 1000,
    NATS_URL: 'nats://localhost:4222',
    NATS_CREDS: 'fixture',
    CONSUMER_MAX_DELIVER: undefined,
    CONSUMER_RETRY_MS: undefined,
    OUTBOX_BATCH_SIZE: 5,
    OUTBOX_POLL_MS: 100,
    PUBLIC_ORIGIN: 'https://example.test',
    ACCESS_SIGNING_KEY: pem,
    REFRESH_ENCRYPTION_KEY: Buffer.alloc(32),
    MFA_ENCRYPTION_KEY: Buffer.alloc(32),
    ERASURE_LEDGER_ENDPOINT: undefined,
    ERASURE_LEDGER_REGION: undefined,
    ERASURE_LEDGER_BUCKET: undefined,
    ERASURE_LEDGER_KEY_ID: undefined,
    ERASURE_LEDGER_APP_KEY: undefined,
    AUTH_HASH_KEY: 'fixture',
    TURNSTILE_SECRET: undefined,
    RESEND_API_KEY: undefined,
    RESEND_WEBHOOK_SECRET: undefined,
    RESEND_FROM_EMAIL: undefined,
    RESEND_DEBUG: undefined,
    GOOGLE_CLIENT_ID: undefined,
    GOOGLE_CLIENT_SECRET: undefined,
    GOOGLE_REDIRECT_URI: undefined,
    OTLP_TRACES_URL: undefined,
  };
  let dbAvailable = true;
  const execute: ServiceDatabase['execute'] = async () => {
    if (!dbAvailable) throw new Error('database unavailable');
    return [];
  };
  const db: ServiceDatabase = {
    execute,
    transaction: (run) => run({ execute }),
    listen: async () => async () => {},
    close: vi.fn(async () => {}),
  };
  const logger = createLogger('silent');
  expect(() =>
    createIdentityService({ ...options, APP_ENV: 'production' }, db, logger),
  ).toThrow('Thiếu cấu hình kho nhật ký xoá.');
  expect(() =>
    createIdentityService(
      {
        ...options,
        ERASURE_LEDGER_ENDPOINT: 'https://s3.example.test',
      },
      db,
      logger,
    ),
  ).toThrow('Thiếu cấu hình kho nhật ký xoá.');
  const app = await createServiceApp(
    createIdentityService(options, db, logger),
    logger,
  );
  try {
    await app.app.listen(0, '127.0.0.1');
    const url = await app.app.getUrl();
    const request = (path: string, headers?: Record<string, string>) =>
      fetch(url + path, headers ? { headers } : undefined);
    expect((await request('/health/live')).status).toBe(200);
    expect((await request('/health/ready')).status).toBe(200);
    expect(broker.runConsumer).toHaveBeenCalledExactlyOnceWith(
      expect.any(Object),
      expect.objectContaining({
        name: 'identity-erasure-completions',
        handle: expect.any(Function),
      }),
    );

    const snapshot = '/internal/v1/auth/revocations';
    expect((await request(snapshot)).status).toBe(401);
    const wrong = createServiceTokenSigner('settings', pem)('identity');
    expect((await request(snapshot, { 'x-service-token': wrong })).status).toBe(
      401,
    );
    const correct = createServiceTokenSigner('gateway', pem)('identity');
    const response = await request(snapshot, { 'x-service-token': correct });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [], nextCursor: null });

    dbAvailable = false;
    expect((await request('/health/ready')).status).toBe(503);
    expect((await request('/health/live')).status).toBe(200);
  } finally {
    await app.close();
  }
  expect(db.close).toHaveBeenCalledOnce();
  expect(broker.close).toHaveBeenCalledOnce();
});
