import { commonServiceEnv, defineEnv } from '@ltt/service-kit';

export const env = defineEnv({
  APP_ENV: commonServiceEnv.APP_ENV,
  HTTP_HOST: commonServiceEnv.HTTP_HOST,
  HTTP_PORT: commonServiceEnv.HTTP_PORT,
  LOG_LEVEL: commonServiceEnv.LOG_LEVEL,
  SHUTDOWN_TIMEOUT_MS: commonServiceEnv.SHUTDOWN_TIMEOUT_MS,
  OTLP_TRACES_URL: commonServiceEnv.OTLP_TRACES_URL,
});
