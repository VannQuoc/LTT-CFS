import type { Access, AuthResult } from '../api/auth-client';
import { sessionStore } from './session';
import type { SessionStore } from './session';

/**
 * Làm mới access token khi nhiều tab cùng mở (Plan 2 §12): chỉ một tab gọi refresh
 * tại một thời điểm nhờ Web Locks, token mới gửi sang tab khác qua BroadcastChannel.
 * Như vậy refresh token xoay vòng không bị hai tab dùng cùng lúc, không phải dựa vào
 * cửa sổ ân hạn phía server.
 */
export const refreshLockName = 'ltt-auth-refresh';
export const sessionChannelName = 'ltt-auth';

/**
 * Làm mới trước khi hết hạn một khoảng này. Đây là chi tiết cài đặt của client, không
 * phải tham số vận hành: access token sống tối đa 10 phút (Plan 3 §4.2).
 */
export const refreshMarginMs = 60_000;

type SessionMessage =
  | { type: 'session'; accessToken: string; expiresAt: number }
  | { type: 'signed-out' };

type Channel = {
  postMessage(data: unknown): void;
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent) => void,
  ): void;
  close(): void;
};
type Locks = Pick<LockManager, 'request'>;

export type RefreshOutcome = 'signed-in' | 'signed-out' | 'offline';

export type SessionSyncDeps = {
  refresh: () => Promise<AuthResult<Access>>;
  locks?: Locks;
  channel?: Channel;
  /** Kho phiên của tab; test truyền kho riêng cho từng tab giả. */
  store?: SessionStore;
  now?: () => number;
};

// Lỗi tạm thời thì giữ trạng thái và thử lại sau; lỗi khác nghĩa là cookie không còn dùng được.
const transient = new Set([
  'network',
  'identity.unavailable',
  'identity.hash_busy',
  'identity.rate_limited',
]);

export function createSessionSync({
  refresh,
  locks,
  channel,
  store = sessionStore,
  now = Date.now,
}: SessionSyncDeps) {
  const { get: getSession, set: setSession, clear: clearSession } = store;
  let inFlight: Promise<RefreshOutcome> | undefined;

  channel?.addEventListener('message', (event: MessageEvent) => {
    const message = event.data as SessionMessage | undefined;
    if (message?.type === 'session') {
      setSession(
        message.accessToken,
        (message.expiresAt - now()) / 1000,
        now(),
      );
    } else if (message?.type === 'signed-out') {
      clearSession();
    }
  });

  async function refreshOnce(): Promise<RefreshOutcome> {
    // Tab khác có thể vừa làm mới trong lúc tab này chờ khoá.
    const existing = getSession();
    if (existing && existing.expiresAt - now() > refreshMarginMs) {
      return 'signed-in';
    }
    const result = await refresh();
    // Trong lúc chờ, tab khác có thể đã đăng nhập hoặc đăng xuất: kết quả này đã cũ,
    // không được ghi đè hay xoá phiên mới.
    if (getSession() !== existing) {
      return getSession() ? 'signed-in' : 'signed-out';
    }
    if (result.ok) {
      publish(result.value);
      return 'signed-in';
    }
    if (transient.has(result.failure.code)) return 'offline';
    signOut();
    return 'signed-out';
  }

  /** Nhận access token mới (đăng nhập hoặc làm mới) và báo cho các tab khác. */
  function publish(access: Access) {
    const at = now();
    setSession(access.accessToken, access.expiresInSeconds, at);
    const session = getSession();
    if (session) {
      channel?.postMessage({
        type: 'session',
        accessToken: session.accessToken,
        expiresAt: session.expiresAt,
      } satisfies SessionMessage);
    }
  }

  function signOut() {
    clearSession();
    channel?.postMessage({ type: 'signed-out' } satisfies SessionMessage);
  }

  return {
    publish,
    signOut,
    /** Gọi nhiều lần trong một tab vẫn chỉ có một lượt refresh đang chạy. */
    refresh(): Promise<RefreshOutcome> {
      inFlight ??= (
        locks
          ? (locks.request(
              refreshLockName,
              refreshOnce,
            ) as Promise<RefreshOutcome>)
          : refreshOnce()
      ).finally(() => {
        inFlight = undefined;
      });
      return inFlight;
    },
    close() {
      channel?.close();
    },
  };
}

export type SessionSync = ReturnType<typeof createSessionSync>;
