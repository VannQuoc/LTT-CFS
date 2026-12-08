import type { ServiceDatabase } from '@ltt/db-kit';
import { createLogger, createServiceApp } from '@ltt/service-kit';
import { expect, it, vi } from 'vitest';
import { createCommunityService } from '../src/app.module.js';

const nats = vi.hoisted(() => ({
  isClosed: vi.fn(() => false),
  close: vi.fn(async () => {}),
  startSettings: vi.fn(async () => {}),
  stopSettings: vi.fn(),
  sendEvent: vi.fn(async () => {}),
}));

vi.mock('@ltt/service-kit', async (load) => {
  const actual = await load<typeof import('@ltt/service-kit')>();
  return {
    ...actual,
    createNatsConnector: () => async () => nats,
    createEventPublisher: () => nats.sendEvent,
    runDurableConsumer: async () => {},
    openNatsServiceTokenKeys: async () => () => undefined,
    openNatsUserPreferences: async () => async () => undefined,
    SettingsClient: class {
      ready = true;
      start = nats.startSettings;
      stop = nats.stopSettings;
    },
  };
});

it('khởi tạo dịch vụ, kiểm tra DB qua health endpoint và đóng kết nối', async () => {
  const database = {
    execute: vi.fn(async () => []),
    close: vi.fn(async () => {}),
    transaction: async (run) => run({ execute: async () => [] }),
    listen: vi.fn<ServiceDatabase['listen']>(async () => async () => {}),
  } satisfies ServiceDatabase;
  const app = await createServiceApp(
    createCommunityService(
      {
        APP_ENV: 'dev',
        EXPORT_STORE: undefined,
        HTTP_HOST: '127.0.0.1',
        HTTP_PORT: 8080,
        LOG_LEVEL: 'silent',
        OTLP_TRACES_URL: undefined,
        SHUTDOWN_TIMEOUT_MS: 1000,
        STARTUP_TIMEOUT_MS: 1000,
        DATABASE_URL: 'postgres://ltt@localhost/ltt',
        DB_POOL_MAX: 2,
        DB_POOL_MAX_WAITING: 10,
        DB_POOL_TIMEOUT_MS: 1000,
        DB_POOL_IDLE_TIMEOUT_MS: 1000,
        NATS_URL: 'nats://localhost:4222',
        NATS_CREDS: 'test-only',
        CONSUMER_MAX_DELIVER: undefined,
        CONSUMER_RETRY_MS: undefined,
        OUTBOX_BATCH_SIZE: 2,
        OUTBOX_POLL_MS: 1000,
      },
      database,
      createLogger('silent'),
    ),
    createLogger('silent'),
  );
  try {
    expect(database.execute).toHaveBeenCalledOnce();
    expect(nats.startSettings).toHaveBeenCalledOnce();
    expect(database.listen).toHaveBeenCalledWith(
      'outbox_ready',
      expect.any(Function),
    );
    expect(nats.startSettings.mock.invocationCallOrder[0]).toBeLessThan(
      database.listen.mock.invocationCallOrder[0]!,
    );
    expect((await app.server.inject('/health/live')).statusCode).toBe(200);
    expect((await app.server.inject('/health/ready')).statusCode).toBe(200);
    expect(database.execute).toHaveBeenCalledTimes(2);
    database.execute.mockRejectedValueOnce(new Error('Lỗi kết nối DB.'));
    expect((await app.server.inject('/health/ready')).statusCode).toBe(503);
    expect((await app.server.inject('/groups')).statusCode).toBe(404);
    nats.isClosed.mockReturnValueOnce(true);
    expect((await app.server.inject('/health/ready')).statusCode).toBe(503);
  } finally {
    await app.close();
  }
  expect(database.close).toHaveBeenCalledOnce();
  expect(nats.stopSettings).toHaveBeenCalledOnce();
  expect(nats.close).toHaveBeenCalledOnce();
});
