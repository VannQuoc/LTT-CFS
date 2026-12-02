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

export function useSession(): Session {
  return useSyncExternalStore(subscribe, getSession, () => null);
}
