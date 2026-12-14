'use client';

import { useEffect, useState } from 'react';
import { gatewayFetch } from '@/shared/api/gateway-fetch';
import { createCampusClient } from '@/shared/api/campus-client';
import { createMediaClient } from '@/shared/api/media-client';
import { createMessagingClient } from '@/shared/api/messaging-client';
import { createNotificationClient } from '@/shared/api/notification-client';
import { createP1Client } from '@/shared/api/p1-client';
import { createRealtimeClient } from '@/shared/api/realtime-client';
import { createStoryClient } from '@/shared/api/story-client';
import { createUserSettingsClient } from '@/shared/api/user-settings-client';
import { createAuthClient } from '../api/auth-client';
import { getSession, useSession } from './session';
import {
  createSessionSync,
  refreshMarginMs,
  sessionChannelName,
} from './session-sync';
import type { RefreshOutcome, SessionSync } from './session-sync';

export const authClient = createAuthClient(gatewayFetch);
export const p1Client = createP1Client(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const campusClient = createCampusClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const mediaClient = createMediaClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const notificationClient = createNotificationClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const messagingClient = createMessagingClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const realtimeClient = createRealtimeClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const storyClient = createStoryClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);
export const userSettingsClient = createUserSettingsClient(
  gatewayFetch,
  () => getSession()?.accessToken,
);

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

/** Thử lại khi mất mạng hoặc máy chủ bận: 5 s, 10 s, 20 s… tối đa 60 s. */
const retryBaseMs = 5_000;
const retryMaxMs = 60_000;

/**
 * Giữ phiên cho phần app: tải lại trang thì lấy access token mới bằng refresh cookie,
 * làm mới trước khi token hết hạn, và thử lại khi lần làm mới gặp lỗi tạm thời.
 */
export function useSessionKeeper(): SessionStatus {
  const session = useSession();
  const [status, setStatus] = useState<SessionStatus>(
    session ? 'signed-in' : 'checking',
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const run = () =>
      void sessionSync()
        .refresh()
        .then((outcome) => {
          if (cancelled) return;
          setStatus(outcome);
          if (outcome === 'offline') {
            timer = setTimeout(
              run,
              Math.min(retryMaxMs, retryBaseMs * 2 ** attempt++),
            );
          }
        });

    if (session) {
      setStatus('signed-in');
      timer = setTimeout(
        run,
        Math.max(0, session.expiresAt - Date.now() - refreshMarginMs),
      );
    } else {
      run();
    }
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [session]);

  // Token còn trong bộ nhớ nhưng lần làm mới vừa lỗi tạm thời: vẫn cho dùng tới khi
  // hết hạn; quá hạn thì báo mất kết nối thay vì gửi token hết hạn.
  if (session && status === 'offline') {
    return session.expiresAt > Date.now() ? 'signed-in' : 'offline';
  }
  if (session) return 'signed-in';
  return status === 'signed-in' ? 'checking' : status;
}
