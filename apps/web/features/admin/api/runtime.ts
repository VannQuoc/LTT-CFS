'use client';

import { getSession } from '@/features/auth';
import { gatewayFetch } from '@/shared/api/gateway-fetch';
import { createSettingsClient } from './settings-client';

export const settingsClient = createSettingsClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
