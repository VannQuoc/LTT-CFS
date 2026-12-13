'use client';

import { getSession } from '@/features/auth';
import { gatewayFetch } from '@/shared/api/gateway-fetch';
import { createModerationClient } from './moderation-client';
import { createSettingsClient } from './settings-client';

export const settingsClient = createSettingsClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);

export const moderationClient = createModerationClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
