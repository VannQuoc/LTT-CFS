import { quietUntil } from './push-policy.js';

export function emailPolicy(
  enabled: unknown,
  now: Date,
  { start, end }: { start: number; end: number },
  offsetMinutes: number,
) {
  if (enabled !== true) return { enabled: false };
  const retryAt = quietUntil(now, start, end, offsetMinutes);
  return { enabled: true, ...(retryAt && { retryAt }) };
}
