import { useSyncExternalStore } from 'react';

/**
 * Access token chỉ nằm trong bộ nhớ của tab (Plan 2 §12): không localStorage, không
 * cookie đọc được bằng JS. Tải lại trang thì lấy lại bằng refresh cookie (T18 sau).
 */
type Session = { accessToken: string; expiresAt: number } | null;

let current: Session = null;
const listeners = new Set<() => void>();

export function setSession(
  accessToken: string,
  expiresInSeconds: number,
  now = Date.now(),
) {
  current = { accessToken, expiresAt: now + expiresInSeconds * 1000 };
  for (const listener of listeners) listener();
}

export function clearSession() {
  current = null;
  for (const listener of listeners) listener();
}

export function getSession(): Session {
  return current;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export type SessionStore = {
  get(): Session;
  set(accessToken: string, expiresInSeconds: number, now?: number): void;
  clear(): void;
};

export const sessionStore: SessionStore = {
  get: getSession,
  set: setSession,
  clear: clearSession,
};

/** Tạo kho phiên độc lập, dùng trong test để mô phỏng nhiều tab. */
export function createSessionStore(): SessionStore {
  let value: Session = null;
  return {
    get: () => value,
    set: (accessToken, expiresInSeconds, now = Date.now()) => {
      value = { accessToken, expiresAt: now + expiresInSeconds * 1000 };
    },
    clear: () => {
      value = null;
    },
  };
}

/**
 * Chủ thể (`sub`) của access token, chỉ dùng để nhận ra đổi tài khoản trên giao diện.
 * Không kiểm chữ ký: việc đó là của gateway.
 */
function sessionClaim(accessToken: string, claim: 'sub' | 'sid'): string {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/gu, '+').replace(/_/gu, '/'));
    const value = (JSON.parse(json) as Partial<Record<typeof claim, unknown>>)[
      claim
    ];
    return typeof value === 'string' ? value : '';
  } catch {
    return '';
  }
}

export const tokenSubject = (token: string) => sessionClaim(token, 'sub');
export const tokenSessionId = (token: string) => sessionClaim(token, 'sid');

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, () => null);
}
