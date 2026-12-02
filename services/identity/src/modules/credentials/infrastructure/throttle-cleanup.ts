import { setTimeout } from 'node:timers/promises';
import type { PgAuthThrottle } from './pg-auth-throttle.js';

export async function runThrottleCleanup(
  throttle: Pick<PgAuthThrottle, 'pruneExpired'>,
  policy: () => {
    windowSeconds: number;
    cleanupBatchSize: number;
    cleanupIntervalSeconds: number;
  },
  signal: AbortSignal,
  onError: () => void,
) {
  while (!signal.aborted) {
    const settings = policy();
    try {
      await throttle.pruneExpired(
        settings.windowSeconds,
        settings.cleanupBatchSize,
      );
    } catch {
      onError();
    }
    try {
      await setTimeout(settings.cleanupIntervalSeconds * 1000, undefined, {
        signal,
        ref: false,
      });
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }
}
