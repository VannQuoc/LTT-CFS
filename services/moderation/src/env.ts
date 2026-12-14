import { exportStoreEnv } from '@ltt/service-kit';
import {
  commonServiceEnv,
  consumerEnv,
  defineEnv,
  outboxEnv,
} from '@ltt/service-kit';

import { z } from 'zod';

const common = commonServiceEnv;
const httpOrigin = z
  .url({ protocol: /^https?$/u })
  .refine((value) => new URL(value).origin === value);

export const env = defineEnv({
  ...exportStoreEnv,
  APP_ENV: common.APP_ENV,
  SERVICE_SIGNING_KEY: {
    schema: z.string().min(1),
    required: true,
    secret: true,
    description: 'Khoá riêng Ed25519 của Moderation.',
  },
  IDENTITY_ORIGIN: {
    schema: httpOrigin,
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Identity.',
  },
  COMMUNITY_ORIGIN: {
    schema: httpOrigin,
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Community.',
  },
  CAMPUS_ORIGIN: {
    schema: httpOrigin,
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Campus.',
  },
  CONTENT_ORIGIN: {
    schema: httpOrigin,
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Content.',
  },
  MESSAGING_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Messaging.',
  },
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
});
