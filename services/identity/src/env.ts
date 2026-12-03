import { defineEnv } from '@ltt/service-kit';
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

export const env = defineEnv({
  GOOGLE_CLIENT_ID: {
    schema: z.string().min(1),
    description: 'Client ID ứng dụng Google OIDC.',
    required: false,
    secret: false,
  },
  GOOGLE_CLIENT_SECRET: {
    schema: z.string().min(1),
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
  MFA_ENCRYPTION_KEY: {
    schema: key,
    description: 'Khóa AES-256-GCM mã hóa bí mật TOTP, dạng base64url.',
    required: false,
    secret: true,
  },
});

export function readAuthEnv(
  source?: Readonly<Record<string, string | undefined>>,
) {
  const values = env.read(source);
  const clientId = values.GOOGLE_CLIENT_ID;
  const clientSecret = values.GOOGLE_CLIENT_SECRET;
  const redirectUri = values.GOOGLE_REDIRECT_URI;
  let google:
    { clientId: string; clientSecret: string; redirectUri: string } | undefined;
  if (clientId || clientSecret || redirectUri) {
    if (!clientId || !clientSecret || !redirectUri)
      throw new Error('Thiếu cấu hình Google OIDC hợp lệ.');
    google = { clientId, clientSecret, redirectUri };
  }
  return { google, mfaKey: values.MFA_ENCRYPTION_KEY };
}
