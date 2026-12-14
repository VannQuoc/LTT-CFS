import {
  commonServiceEnv as common,
  consumerEnv,
  defineEnv,
} from '@ltt/service-kit';
import { z } from 'zod';

const origin = z
  .url({ protocol: /^https?$/u })
  .refine((value) => new URL(value).origin === value);
const upstream = (description: string) =>
  ({ schema: origin, description, secret: false, required: false }) as const;

export const env = defineEnv({
  APP_ENV: common.APP_ENV,
  HTTP_HOST: common.HTTP_HOST,
  HTTP_PORT: common.HTTP_PORT,
  STARTUP_TIMEOUT_MS: common.STARTUP_TIMEOUT_MS,
  SHUTDOWN_TIMEOUT_MS: common.SHUTDOWN_TIMEOUT_MS,
  LOG_LEVEL: common.LOG_LEVEL,
  OTLP_TRACES_URL: common.OTLP_TRACES_URL,
  NATS_URL: common.NATS_URL,
  NATS_CREDS: { ...common.NATS_CREDS, required: true },
  VALKEY_URL: common.VALKEY_URL,
  VALKEY_PASSWORD: common.VALKEY_PASSWORD,
  ...consumerEnv,
  SERVICE_SIGNING_KEY: {
    schema: z.string().min(1),
    required: true,
    secret: true,
    description: 'Khoá ký riêng của Realtime.',
  },
  PUBLIC_ORIGIN: {
    schema: origin,
    required: true,
    secret: false,
    description: 'Origin web công khai được phép mở WebSocket.',
  },
  WS_PORT: {
    schema: z.coerce.number().int().min(1).max(65535),
    required: true,
    secret: false,
    description: 'Cổng WebSocket trong mạng proxy.',
  },
  IDENTITY_ORIGIN: upstream('Origin HTTP nội bộ của Identity.'),
  MESSAGING_ORIGIN: upstream('Origin HTTP nội bộ của Messaging.'),
  COMMUNITY_ORIGIN: upstream('Origin HTTP nội bộ của Community.'),
});
