import { z } from 'zod';
import { createGatewayRequest, json } from './p1-client';

// Cài đặt cá nhân (docs/api/settings.md "Cài đặt cá nhân", notification-email.md).
// `values` là ghi đè của người dùng, `effective` đã tính mặc định do admin đặt.
const preferences = z.object({
  version: z.int().nonnegative(),
  values: z.record(z.string(), z.unknown()),
  effective: z.record(z.string(), z.unknown()).default({}),
  lockedBy: z.unknown().optional(),
});

export type UserPreferences = z.output<typeof preferences>;

/** Khoá bị cấp trên khoá; `lockedBy` chấp nhận mảng khoá hoặc bản đồ khoá. */
export function isLocked(data: UserPreferences, key: string) {
  const locked = data.lockedBy;
  if (Array.isArray(locked)) return locked.includes(key);
  if (locked && typeof locked === 'object')
    return Boolean((locked as Record<string, unknown>)[key]);
  return false;
}

export function createUserSettingsClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read } = createGatewayRequest(request, accessToken);
  const path = '/settings/me/preferences';
  return {
    get: (signal?: AbortSignal) => read(path, preferences, { signal }),
    put: (version: number, values: Record<string, unknown>) =>
      read(path, preferences, json({ version, values }, 'PUT')),
  };
}
