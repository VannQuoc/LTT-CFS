import { commonServiceEnv, defineEnv } from '@ltt/service-kit';
import { z } from 'zod';

const httpFields = {
  APP_ENV: commonServiceEnv.APP_ENV,
  HTTP_HOST: commonServiceEnv.HTTP_HOST,
  HTTP_PORT: commonServiceEnv.HTTP_PORT,
  LOG_LEVEL: commonServiceEnv.LOG_LEVEL,
  SHUTDOWN_TIMEOUT_MS: commonServiceEnv.SHUTDOWN_TIMEOUT_MS,
  OTLP_TRACES_URL: commonServiceEnv.OTLP_TRACES_URL,
};

export const httpEnv = defineEnv(httpFields);

const origin = (protocol: RegExp) =>
  z.url({ protocol }).refine((value) => new URL(value).origin === value);

export const env = defineEnv({
  ...httpFields,
  NATS_URL: commonServiceEnv.NATS_URL,
  NATS_CREDS: { ...commonServiceEnv.NATS_CREDS, required: true },
  STARTUP_TIMEOUT_MS: commonServiceEnv.STARTUP_TIMEOUT_MS,
  VALKEY_URL: commonServiceEnv.VALKEY_URL,
  VALKEY_PASSWORD: commonServiceEnv.VALKEY_PASSWORD,
  SERVICE_SIGNING_KEY: {
    schema: z.string().min(1),
    required: true,
    secret: true,
    description: 'Khóa riêng Ed25519 ký token nội bộ của Gateway.',
  },
  IDENTITY_ORIGIN: {
    schema: origin(/^https?$/u),
    required: true,
    secret: false,
    description: 'Origin HTTP nội bộ chỉ trỏ đến Identity.',
  },
  CONTENT_ORIGIN: {
    schema: origin(/^https?$/u),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Content.',
  },
  MEDIA_ORIGIN: {
    schema: z.url({ protocol: /^https?$/u }),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Media.',
  },
  NOTIFICATION_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    description: 'Origin HTTP Notification.',
    secret: false,
    required: false,
  },
  CAMPUS_ORIGIN: {
    schema: origin(/^https?$/u),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Campus.',
  },
  MODERATION_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    description: 'Origin HTTP nội bộ của Moderation.',
    secret: false,
    required: false,
  },
  REALTIME_ORIGIN: {
    schema: origin(/^https?$/u),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Realtime.',
  },
  MESSAGING_ORIGIN: {
    schema: z.url({ protocol: /^https?$/u }),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Messaging.',
  },
  SETTINGS_ORIGIN: {
    schema: origin(/^https?$/u),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Settings.',
  },
  COMMUNITY_ORIGIN: {
    schema: origin(/^https?$/u),
    required: false,
    secret: false,
    description: 'Origin HTTP nội bộ của Community.',
  },
  PUBLIC_ORIGIN: {
    schema: origin(/^https$/u),
    required: true,
    secret: false,
    description: 'Origin HTTPS của web dùng để kiểm tra refresh.',
  },
  TRUSTED_TUNNEL_PEERS: {
    schema: z
      .string()
      .transform((value) => value.split(',').map((ip) => ip.trim()))
      .pipe(
        z.array(z.union([z.ipv4(), z.ipv6(), z.cidrv4(), z.cidrv6()])).min(1),
      ),
    required: true,
    secret: false,
    description:
      'IP socket của Tunnel hoặc Caddy đã xác thực Tunnel, phân cách bằng dấu phẩy.',
  },
  REVOCATION_DURABLE: {
    schema: z.string().regex(/^gateway-revocations-[a-z0-9-]+$/u),
    required: true,
    secret: false,
    description: 'Tên consumer thu hồi dành riêng cho tiến trình này.',
  },
});
