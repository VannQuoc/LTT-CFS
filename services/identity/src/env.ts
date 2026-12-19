import { exportStoreEnv } from '@ltt/service-kit';
import {
  commonServiceEnv,
  consumerEnv,
  defineEnv,
  EnvError,
  outboxEnv,
} from '@ltt/service-kit';
import type { ObjectStoreOptions } from '@ltt/object-store';
import { z } from 'zod';

const key = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/u)
  .transform((value) => Buffer.from(value, 'base64url'))
  .refine((value) => value.length === 32);
const redirect = z.url({ protocol: /^https$/u }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.hash;
});

const optionalProviderSecret = z
  .string()
  .min(1)
  .transform((value) => (value === 'disabled' ? undefined : value));

export const env = defineEnv({
  ...exportStoreEnv,
  APP_ENV: commonServiceEnv.APP_ENV,
  HTTP_HOST: commonServiceEnv.HTTP_HOST,
  HTTP_PORT: commonServiceEnv.HTTP_PORT,
  LOG_LEVEL: commonServiceEnv.LOG_LEVEL,
  OTLP_TRACES_URL: commonServiceEnv.OTLP_TRACES_URL,
  SHUTDOWN_TIMEOUT_MS: commonServiceEnv.SHUTDOWN_TIMEOUT_MS,
  STARTUP_TIMEOUT_MS: commonServiceEnv.STARTUP_TIMEOUT_MS,
  DATABASE_URL: commonServiceEnv.DATABASE_URL,
  DB_POOL_MAX: commonServiceEnv.DB_POOL_MAX,
  DB_POOL_MAX_WAITING: commonServiceEnv.DB_POOL_MAX_WAITING,
  DB_POOL_TIMEOUT_MS: commonServiceEnv.DB_POOL_TIMEOUT_MS,
  DB_POOL_IDLE_TIMEOUT_MS: commonServiceEnv.DB_POOL_IDLE_TIMEOUT_MS,
  NATS_URL: commonServiceEnv.NATS_URL,
  NATS_CREDS: { ...commonServiceEnv.NATS_CREDS, required: true },
  ...outboxEnv,
  ...consumerEnv,
  PUBLIC_ORIGIN: {
    schema: z
      .url({ protocol: /^https$/u })
      .refine((value) => new URL(value).origin === value),
    description: 'Origin công khai của web.',
    required: true,
    secret: false,
  },
  ACCESS_SIGNING_KEY: {
    schema: z.string().min(1),
    description: 'Khóa riêng Ed25519 ký access token.',
    required: true,
    secret: true,
  },
  REFRESH_ENCRYPTION_KEY: {
    schema: key,
    description: 'Khóa mã hóa refresh token trong cửa sổ ân hạn.',
    required: true,
    secret: true,
  },
  AUTH_HASH_KEY: {
    schema: key.transform((value) => value.toString('base64url')),
    description: 'Khóa HMAC cho bộ đếm và thông tin xác minh.',
    required: true,
    secret: true,
  },
  TURNSTILE_SECRET: {
    schema: optionalProviderSecret,
    description: 'Bí mật xác minh Turnstile.',
    required: false,
    secret: true,
  },
  RESEND_API_KEY: {
    schema: optionalProviderSecret,
    description: 'Khoá gửi email giao dịch qua Resend.',
    required: false,
    secret: true,
  },
  RESEND_WEBHOOK_SECRET: {
    schema: optionalProviderSecret.refine(
      (value) =>
        value === undefined ||
        (/^whsec_[A-Za-z0-9+/]+={0,2}$/u.test(value) &&
          Buffer.from(value.slice(6), 'base64').length >= 16),
    ),
    description: 'Bí mật ký webhook Resend.',
    required: false,
    secret: true,
  },
  RESEND_FROM_EMAIL: {
    schema: z.union([
      z.email(),
      z.literal('disabled').transform(() => undefined),
    ]),
    description: 'Địa chỉ gửi trên tên miền đã xác minh với Resend.',
    required: false,
    secret: false,
  },
  RESEND_DEBUG: {
    schema: z.literal('false'),
    description: 'Giữ log gỡ lỗi của SDK Resend ở trạng thái tắt.',
    required: false,
    secret: false,
  },
  GOOGLE_CLIENT_ID: {
    schema: z.string().min(1),
    description: 'Client ID ứng dụng Google OIDC.',
    required: false,
    secret: false,
  },
  GOOGLE_CLIENT_SECRET: {
    schema: optionalProviderSecret,
    description: 'Bí mật ứng dụng Google OIDC.',
    required: false,
    secret: true,
  },
  GOOGLE_REDIRECT_URI: {
    schema: redirect,
    description: 'URI HTTPS đã đăng ký với Google OIDC.',
    required: false,
    secret: false,
  },
  CAMPUS_ENABLED: {
    schema: z.enum(['0', '1']).transform((value) => value === '1'),
    required: false,
    secret: false,
    description: 'Campus có mặt trong manifest và tham gia xoá, xuất dữ liệu.',
  },
  MESSAGING_ENABLED: {
    schema: z.enum(['0', '1']).transform((value) => value === '1'),
    required: false,
    secret: false,
    description:
      'Messaging tham gia xoá và xuất dữ liệu theo manifest triển khai.',
  },
  MEDIA_ERASURE_ENABLED: {
    schema: z.enum(['0', '1']).transform((value) => value === '1'),
    required: false,
    secret: false,
    description: 'Chờ xác nhận xoá từ Media khi manifest có Media.',
  },
  ERASURE_LEDGER_ENDPOINT: {
    schema: redirect,
    description: 'Điểm cuối HTTPS của kho nhật ký xoá.',
    required: false,
    secret: false,
  },
  ERASURE_LEDGER_REGION: {
    schema: z.string().regex(/^[a-z0-9-]+$/u),
    description: 'Vùng ký yêu cầu tới kho nhật ký xoá.',
    required: false,
    secret: false,
  },
  ERASURE_LEDGER_BUCKET: {
    schema: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/u),
    description: 'Bucket nhật ký xoá.',
    required: false,
    secret: false,
  },
  ERASURE_LEDGER_KEY_ID: {
    schema: z.string().min(1),
    description: 'Mã khoá ứng dụng của bucket nhật ký xoá.',
    required: false,
    secret: true,
  },
  ERASURE_LEDGER_APP_KEY: {
    schema: z.string().min(1),
    description: 'Bí mật khoá ứng dụng của bucket nhật ký xoá.',
    required: false,
    secret: true,
  },
  MFA_ENCRYPTION_KEY: {
    schema: key,
    description: 'Khóa AES-256-GCM mã hóa bí mật TOTP, dạng base64url.',
    required: true,
    secret: true,
  },
});

export function readAuthEnv(values: ReturnType<typeof env.read>) {
  const clientId = values.GOOGLE_CLIENT_ID;
  const clientSecret = values.GOOGLE_CLIENT_SECRET;
  const redirectUri = values.GOOGLE_REDIRECT_URI;
  let google:
    { clientId: string; clientSecret: string; redirectUri: string } | undefined;
  if (clientId || clientSecret || redirectUri) {
    if (!clientId || !clientSecret || !redirectUri)
      throw new EnvError(
        ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']
          .filter((name) => !values[name as keyof typeof values])
          .map((name) => ({
            name: name === 'GOOGLE_CLIENT_SECRET' ? name + '_FILE' : name,
            reason: 'thiếu' as const,
          })),
      );
    google = { clientId, clientSecret, redirectUri };
  }
  return { google, mfaKey: values.MFA_ENCRYPTION_KEY };
}

export function readErasureLedgerEnv(
  values: ReturnType<typeof env.read>,
): ObjectStoreOptions | undefined {
  const {
    ERASURE_LEDGER_ENDPOINT: endpoint,
    ERASURE_LEDGER_REGION: region,
    ERASURE_LEDGER_BUCKET: bucket,
    ERASURE_LEDGER_KEY_ID: accessKeyId,
    ERASURE_LEDGER_APP_KEY: secretAccessKey,
  } = values;
  if (endpoint && region && bucket && accessKeyId && secretAccessKey)
    return { endpoint, region, bucket, accessKeyId, secretAccessKey };
  if (values.APP_ENV !== 'production' && !endpoint && !region && !bucket)
    return undefined;
  throw new EnvError(
    [
      ['ERASURE_LEDGER_ENDPOINT', endpoint],
      ['ERASURE_LEDGER_REGION', region],
      ['ERASURE_LEDGER_BUCKET', bucket],
      ['ERASURE_LEDGER_KEY_ID_FILE', accessKeyId],
      ['ERASURE_LEDGER_APP_KEY_FILE', secretAccessKey],
    ]
      .filter(([, value]) => !value)
      .map(([name]) => ({ name: name!, reason: 'thiếu' as const })),
  );
}
