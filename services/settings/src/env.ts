import {
  commonServiceEnv,
  defineEnv,
  operatorEnv,
  outboxEnv,
} from '@ltt/service-kit';
import { z } from 'zod';

export const env = defineEnv({
  ...commonServiceEnv,
  ...operatorEnv,
  ...outboxEnv,
  SETTINGS_RECONCILE_MS: {
    schema: z.coerce.number().int().positive(),
    description: 'Khoảng đối soát lại toàn bộ NATS KV với PostgreSQL.',
    required: true,
    secret: false,
  },
});
