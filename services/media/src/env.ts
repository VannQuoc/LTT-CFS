import { exportStoreEnv } from '@ltt/service-kit';
import { z } from 'zod';
import {
  commonServiceEnv as common,
  consumerEnv,
  defineEnv,
  outboxEnv,
} from '@ltt/service-kit';

const text = (description: string, secret = false) => ({
  schema: z.string().min(1),
  required: true as const,
  secret,
  description,
});
const url = (description: string) => ({
  ...text(description),
  schema: z.url({ protocol: /^https?$/u }),
});

export const env = defineEnv({
  ...exportStoreEnv,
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
  ...outboxEnv,
  ...consumerEnv,
  MEDIA_ROLE: {
    schema: z.enum(['api', 'worker']),
    required: true,
    secret: false,
    description: 'Vai trò tiến trình Media.',
  },
  R2_ENDPOINT: url('Điểm cuối S3 của R2.'),
  R2_ACCESS_KEY_ID: text('Khoá truy cập R2.', true),
  R2_SECRET_ACCESS_KEY: text('Bí mật truy cập R2.', true),
  MEDIA_PRIVATE_BUCKET: text('Bucket R2 riêng tư.'),
  MEDIA_PUBLIC_BUCKET: text('Bucket R2 công khai.'),
  MEDIA_PUBLIC_ORIGIN: url('Origin CDN công khai.'),
  CLOUDFLARE_MEDIA_ZONE: {
    ...text('Mã vùng Cloudflare.'),
    schema: z.string().regex(/^[a-f0-9]{32}$/u),
  },
  CLOUDFLARE_MEDIA_TOKEN: text('Token xoá cache Cloudflare.', true),
});
