'use client';

import { useEffect, useState } from 'react';
import { createAuthClient } from '../api/auth-client';
import { useSession } from './session';
import {
  createSessionSync,
  refreshMarginMs,
  sessionChannelName,
} from './session-sync';
import type { RefreshOutcome, SessionSync } from './session-sync';

export const authClient = createAuthClient();

let sync: SessionSync | undefined;

/** Một bộ đồng bộ phiên cho mỗi tab, tạo khi chạy trên trình duyệt. */
export function sessionSync(): SessionSync {
  sync ??= createSessionSync({
    refresh: () => authClient.refresh(),
    locks: typeof navigator !== 'undefined' ? navigator.locks : undefined,
    channel:
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(sessionChannelName)
        : undefined,
  });
  return sync;
}

export type SessionStatus = 'checking' | RefreshOutcome;

/**
 * Giữ phiên cho phần app: tải lại trang thì lấy access token mới bằng refresh cookie,
 * và làm mới trước khi token hết hạn.
 */
export function useSessionKeeper(): SessionStatus {
  const session = useSession();
  const [status, setStatus] = useState<SessionStatus>(
    session ? 'signed-in' : 'checking',
  );

  useEffect(() => {
    let cancelled = false;
    const run = () =>
      void sessionSync()
        .refresh()
        .then((outcome) => {
          if (!cancelled) setStatus(outcome);
        });

    if (!session) {
      run();
      return () => {
        cancelled = true;
      };
    }
    setStatus('signed-in');
    const delay = Math.max(0, session.expiresAt - Date.now() - refreshMarginMs);
    const timer = setTimeout(run, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session]);

  return session ? 'signed-in' : status;
}
