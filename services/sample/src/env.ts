import {
  commonServiceEnv,
  defineEnv,
  operatorEnv,
  outboxEnv,
} from '@ltt/service-kit';
import { z } from 'zod';

export const env = defineEnv({
  ...commonServiceEnv,
  OPERATOR_TOKEN: operatorEnv.OPERATOR_TOKEN,
  ...outboxEnv,
  CONSUMER_MAX_DELIVER: {
    schema: z.coerce.number().int().positive(),
    description: 'Số lần tối đa trước khi chuyển sự kiện sang dead letter.',
    required: true,
    secret: false,
  },
  CONSUMER_RETRY_MS: {
    schema: z.coerce.number().int().positive(),
    description: 'Khoảng chờ trước khi thử lại sự kiện lỗi.',
    required: true,
    secret: false,
  },
  WATCH_RETRY_MS: {
    schema: z.coerce.number().int().positive(),
    description: 'Khoảng chờ giữa các lần mở lại watch NATS KV.',
    required: true,
    secret: false,
  },
});
