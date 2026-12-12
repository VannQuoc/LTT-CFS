import { quietHours } from './push-policy.js';

export function emailPolicy(
  enabled: unknown,
  now: Date,
  { start, end }: { start: number; end: number },
) {
  if (enabled !== true) return { enabled: false };
  if (!quietHours(now, start, end)) return { enabled: true };
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  const hour = (now.getUTCHours() + 7) % 24;
  next.setUTCHours(next.getUTCHours() + ((end - hour + 24) % 24));
  return { enabled: true, retryAt: next };
}
