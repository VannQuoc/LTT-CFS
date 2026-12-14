'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ReactNode } from 'react';
import { realtimeClient, useSession } from '@/features/auth';
import { useLocalFixtures } from '@/shared/config/env';
import { RealtimeConnection } from './connection';
import type { RealtimeStatus } from './connection';

const Context = createContext<RealtimeConnection | null>(null);

const socketUrl = () => {
  const url = new URL('/ws', window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
};

/**
 * Giữ một kết nối realtime khi đã đăng nhập. Dữ liệu thử không có máy chủ
 * WebSocket nên tắt hẳn; các màn hình tự hỏi định kỳ khi không `live`.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const client = useQueryClient();
  const signedIn = Boolean(session);
  const [connection] = useState(() =>
    useLocalFixtures ? null : new RealtimeConnection(realtimeClient, socketUrl),
  );

  useEffect(() => {
    if (!connection || !signedIn) return;
    connection.start();
    const refresh = () =>
      void client.invalidateQueries({ queryKey: ['messaging'] });
    const offUpdate = connection.on('update', (update) => {
      void client.invalidateQueries({
        queryKey: ['messaging', 'conversations'],
      });
      if (update.type === 'conversation')
        void client.invalidateQueries({
          queryKey: ['messaging', 'conversation', update.conversationId],
        });
    });
    const offResync = connection.on('resync', refresh);
    return () => {
      offUpdate();
      offResync();
      connection.stop();
    };
  }, [client, connection, signedIn]);

  return <Context.Provider value={connection}>{children}</Context.Provider>;
}

export function useRealtime() {
  return useContext(Context);
}

export function useRealtimeStatus(): RealtimeStatus {
  const connection = useRealtime();
  return useSyncExternalStore(
    (notify) => connection?.on('status', notify) ?? (() => undefined),
    () => connection?.status ?? 'off',
    () => 'off',
  );
}
