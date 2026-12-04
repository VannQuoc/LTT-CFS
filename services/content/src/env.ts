import { commonServiceEnv, defineEnv } from '@ltt/service-kit';
import { z } from 'zod';

const common = commonServiceEnv;
const key = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/u)
  .transform((value) => Buffer.from(value, 'base64url'))
  .refine((value) => value.length === 32);

export const env = defineEnv({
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
  CONTENT_CURSOR_KEY: {
    schema: key,
    description: 'Khóa AES-256-GCM mã hóa con trỏ phân trang, dạng base64url.',
    required: true,
    secret: true,
  },
});
