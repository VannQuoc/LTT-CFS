import { z } from 'zod';
import type { EnvSchema } from './env.js';

const url = (protocol: RegExp) => z.url({ protocol });
const publicUrl = (protocol: RegExp) =>
  url(protocol).refine((value) => !new URL(value).password);
const positive = z.coerce.number().int().positive();
const field = <S extends z.ZodType>(schema: S, description: string) =>
  ({ schema, description, required: true, secret: false }) as const;
const secret = <S extends z.ZodType, R extends boolean>(
  schema: S,
  description: string,
  required: R,
) => ({ schema, description, required, secret: true }) as const;

export const commonServiceEnv = {
  APP_ENV: field(
    z.enum(['production', 'staging', 'drill', 'dev']),
    'Môi trường triển khai.',
  ),
  HTTP_HOST: field(z.string().min(1), 'Địa chỉ lắng nghe HTTP.'),
  HTTP_PORT: field(positive.max(65535), 'Cổng HTTP.'),
  LOG_LEVEL: field(
    z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']),
    'Mức log Pino.',
  ),
  DATABASE_URL: secret(
    url(/^postgres(?:ql)?$/),
    'Chuỗi kết nối tới database và role PostgreSQL riêng của service.',
    true,
  ),
  DB_POOL_MAX: field(
    positive.min(2),
    'Số kết nối PostgreSQL, gồm listener outbox.',
  ),
  DB_POOL_MAX_WAITING: field(
    positive,
    'Số lượt chờ kết nối PostgreSQL tối đa.',
  ),
  DB_POOL_TIMEOUT_MS: field(positive, 'Thời hạn chờ lấy kết nối PostgreSQL.'),
  DB_POOL_IDLE_TIMEOUT_MS: field(
    positive,
    'Thời gian giữ kết nối PostgreSQL rảnh.',
  ),
  NATS_URL: field(publicUrl(/^(nats|tls)$/), 'Địa chỉ NATS.'),
  NATS_CREDS: secret(
    z.string().min(1),
    'Credentials JetStream của service.',
    false,
  ),
  VALKEY_URL: field(publicUrl(/^rediss?$/), 'Địa chỉ Valkey.'),
  VALKEY_PASSWORD: secret(
    z.string().min(1),
    'Mật khẩu Valkey của service.',
    false,
  ),
  STARTUP_TIMEOUT_MS: field(
    positive,
    'Thời gian tối đa cho một thao tác khởi tạo.',
  ),
  SHUTDOWN_TIMEOUT_MS: field(
    positive.max(20_000),
    'Thời gian tối đa để tắt êm.',
  ),
  OTLP_TRACES_URL: {
    ...field(publicUrl(/^https?$/), 'URL OTLP HTTP nhận trace.'),
    required: false,
  },
} satisfies EnvSchema;

export const outboxEnv = {
  OUTBOX_BATCH_SIZE: field(
    positive.max(100),
    'Số sự kiện tối đa trong một lượt relay.',
  ),
  OUTBOX_POLL_MS: field(
    positive.max(1000),
    'Khoảng quét lại khi mất LISTEN/NOTIFY.',
  ),
} satisfies EnvSchema;

export const consumerEnv = {
  CONSUMER_MAX_DELIVER: {
    ...field(
      positive.default(10),
      'Số lần thử trước khi chuyển sự kiện lỗi vào hàng đợi riêng.',
    ),
    required: false,
  },
  CONSUMER_RETRY_MS: {
    ...field(positive.default(1_000), 'Số mili giây chờ thử lại consumer.'),
    required: false,
  },
} satisfies EnvSchema;

export const operatorEnv = {
  OPERATOR_TOKEN: secret(
    z.string().min(32),
    'Token vận hành P0 dùng qua mạng nội bộ.',
    true,
  ),
  OPERATOR_ID: field(z.uuid(), 'Định danh vận hành P0 trong lịch sử thay đổi.'),
} satisfies EnvSchema;
