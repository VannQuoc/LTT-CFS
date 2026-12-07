import { exportStoreEnv } from '@ltt/service-kit';
import {
  commonServiceEnv,
  consumerEnv,
  defineEnv,
  operatorEnv,
  outboxEnv,
} from '@ltt/service-kit';
import { z } from 'zod';

export const env = defineEnv({
  ...exportStoreEnv,
  ...commonServiceEnv,
  ...operatorEnv,
  ...outboxEnv,
  ...consumerEnv,
  SERVICE_SIGNING_KEY: {
    schema: z.string().min(1),
    description: 'Khoá riêng Ed25519 cho các lệnh gọi nội bộ của Settings.',
    required: true,
    secret: true,
  },
  IDENTITY_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    description: 'Origin HTTP nội bộ của Identity.',
    required: false,
    secret: false,
  },
  COMMUNITY_ORIGIN: {
    schema: z
      .url({ protocol: /^https?$/u })
      .refine((value) => new URL(value).origin === value),
    description: 'Origin HTTP nội bộ của Community.',
    required: false,
    secret: false,
  },
  SETTINGS_RECONCILE_MS: {
    schema: z.coerce.number().int().positive(),
    description: 'Khoảng đối soát lại toàn bộ NATS KV với PostgreSQL.',
    required: true,
    secret: false,
  },
});
