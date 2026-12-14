import { exportStoreEnv } from '@ltt/service-kit';
import {
  commonServiceEnv,
  consumerEnv,
  defineEnv,
  outboxEnv,
} from '@ltt/service-kit';
import { z } from 'zod';

const common = commonServiceEnv;
const key = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/u)
  .transform((value) => Buffer.from(value, 'base64url'))
  .refine((value) => value.length === 32);

// Deploy theo digest giữ biến môi trường của task Content cũ.
export const contentOutboxDefaults = {
  OUTBOX_BATCH_SIZE: 50,
  OUTBOX_POLL_MS: 1_000,
};

export const env = defineEnv({
  ...exportStoreEnv,
  CONTENT_MODERATION_RELEASE_ENABLED: {
    schema: z.enum(['true', 'false']).transform((value) => value === 'true'),
    description: 'Bật consumer giải phóng bằng chứng.',
    secret: false,
    required: false,
  },
  MEDIA_ORIGIN: {
    schema: z.url({ protocol: /^https?$/u }),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Media.',
  },
  MESSAGING_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Messaging.',
  },
  COMMUNITY_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ.',
  },
  SERVICE_SIGNING_KEY: {
    schema: z.string().min(1),
    required: true,
    secret: true,
    description: 'Khoá riêng Ed25519 của Content.',
  },
  APP_ENV: common.APP_ENV,
  HTTP_HOST: common.HTTP_HOST,
  HTTP_PORT: common.HTTP_PORT,
  LOG_LEVEL: common.LOG_LEVEL,
  OTLP_TRACES_URL: common.OTLP_TRACES_URL,
  SHUTDOWN_TIMEOUT_MS: common.SHUTDOWN_TIMEOUT_MS,
  STARTUP_TIMEOUT_MS: common.STARTUP_TIMEOUT_MS,
  DATABASE_URL: common.DATABASE_URL,
  DB_POOL_MAX: common.DB_POOL_MAX,
  DB_POOL_MAX_WAITING: common.DB_POOL_MAX_WAITING,
  DB_POOL_TIMEOUT_MS: common.DB_POOL_TIMEOUT_MS,
  DB_POOL_IDLE_TIMEOUT_MS: common.DB_POOL_IDLE_TIMEOUT_MS,
  NATS_URL: common.NATS_URL,
  NATS_CREDS: { ...common.NATS_CREDS, required: true },
  OUTBOX_BATCH_SIZE: { ...outboxEnv.OUTBOX_BATCH_SIZE, required: false },
  OUTBOX_POLL_MS: { ...outboxEnv.OUTBOX_POLL_MS, required: false },
  ...consumerEnv,
  CONTENT_CURSOR_KEY: {
    schema: key,
    description: 'Khóa AES-256-GCM mã hóa con trỏ phân trang, dạng base64url.',
    required: true,
    secret: true,
  },
});
