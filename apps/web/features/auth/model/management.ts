'use client';

import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { P1Error } from '@/shared/api/p1-client';
import { adminAccess } from './admin-access';
import { useAccount } from '../components/account-provider';
import { p1Client } from './session-runtime';
import { tokenSubject, useSession } from './session';

export { adminAccess, hasManagedFlag } from './admin-access';
export type { AdminAccess } from './admin-access';

/**
 * Phạm vi quản lý của phiên: trường, nhóm và trang mình quản lý
 * (`/community/me/management-scopes`). Giao diện chỉ dùng để hiện lối vào;
 * server kiểm tra quyền lại ở từng tuyến.
 */
export function useManagementScopes() {
  const session = useSession();
  const subject = session ? tokenSubject(session.accessToken) : undefined;
  return useQuery({
    queryKey: ['management-scopes', subject],
    queryFn: ({ signal }) => p1Client.managementScopes(signal),
    enabled: subject !== undefined,
    staleTime: 60_000,
    // Backend cũ chưa có tuyến này: coi như không quản lý gì, không thử lại.
    retry: (count, cause) =>
      !(cause instanceof P1Error && cause.status === 404) && count < 2,
  });
}

/** Quyền vào khu quản lý; `pending` khi còn chờ phạm vi quản lý. */
export function useAdminAccess() {
  const account = useAccount();
  const scopes = useManagementScopes();
  const ready = account.status === 'ready' ? account.account : undefined;
  const access = adminAccess(ready, scopes.data);
  return {
    access,
    pending:
      account.status === 'checking' ||
      (!access.system &&
        ready !== undefined &&
        scopes.isPending &&
        scopes.fetchStatus !== 'idle'),
  };
}

// Đăng thay trang: lựa chọn giữ theo tab và theo người dùng, mất khi đăng xuất.
const actingKey = 'ltt-acting-account';
const listeners = new Set<() => void>();

function readActing(): { subject: string; accountId: string } | null {
  try {
    return JSON.parse(sessionStorage.getItem(actingKey) ?? 'null');
  } catch {
    return null;
  }
}

let actingSnapshot: string | null = null;
function snapshot() {
  const value = typeof window === 'undefined' ? null : readActing();
  const text = value ? value.subject + ':' + value.accountId : null;
  if (text !== actingSnapshot) actingSnapshot = text;
  return actingSnapshot;
}

export function setActingAccount(subject: string, accountId: string | null) {
  try {
    if (accountId)
      sessionStorage.setItem(actingKey, JSON.stringify({ subject, accountId }));
    else sessionStorage.removeItem(actingKey);
  } catch {
    // Trình duyệt chặn sessionStorage: không giữ lựa chọn qua lần tải lại.
  }
  for (const listener of listeners) listener();
}

/**
 * Trang đang "đóng vai" để đăng bài. Chỉ trả về khi trang còn nằm trong danh
 * sách mình quản lý, nên bị gỡ quyền là tự về chính mình.
 */
export function useActingAccount() {
  const session = useSession();
  const subject = session ? tokenSubject(session.accessToken) : undefined;
  const scopes = useManagementScopes();
  const raw = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot,
    () => null,
  );
  const [owner, accountId] = raw
    ? [raw.slice(0, raw.indexOf(':')), raw.slice(raw.indexOf(':') + 1)]
    : [];
  const acting =
    owner === subject
      ? scopes.data?.accounts.find((item) => item.id === accountId)
      : undefined;
  return {
    acting: acting ?? null,
    accounts: scopes.data?.accounts ?? [],
    setActing: (id: string | null) => {
      if (subject) setActingAccount(subject, id);
    },
  };
}
