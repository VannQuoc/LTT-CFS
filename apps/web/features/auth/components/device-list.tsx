'use client';

import { DevicesIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import type { AuthFailure, SessionPage } from '../api/auth-client';
import { failureMessage } from '../model/messages';
import { getSession } from '../model/session';
import { authClient, sessionSync } from '../model/session-runtime';

type Item = SessionPage['items'][number];

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatSignedIn(iso: string) {
  return `Đăng nhập lúc ${dateFormat.format(new Date(iso))}`;
}

/** Danh sách phiên của chính người dùng; đăng xuất từ xa từng thiết bị (Plan 2 §8.1). */
export function DeviceList() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<AuthFailure>();
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState<string>();

  const load = useCallback(async (cursor?: string) => {
    const session = getSession();
    if (!session) return;
    setLoadError(undefined);
    const result = await authClient.listSessions(session.accessToken, cursor);
    if (!result.ok) {
      setLoadError(result.failure);
      return;
    }
    setItems((previous) =>
      cursor
        ? [...(previous ?? []), ...result.value.items]
        : result.value.items,
    );
    setNextCursor(result.value.nextCursor);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(item: Item) {
    const session = getSession();
    if (!session) return;
    setBusy(item.sessionId);
    setNotice(undefined);
    const result = await authClient.revokeSession(
      session.accessToken,
      item.sessionId,
    );
    setBusy(undefined);
    // Phiên đã thu hồi từ trước cũng coi như xong: kết quả người dùng muốn đã đạt.
    if (!result.ok && result.failure.code !== 'identity.session_not_found') {
      setNotice(failureMessage(result.failure));
      return;
    }
    if (item.current) {
      sessionSync().signOut();
      router.replace('/login');
      return;
    }
    setItems((previous) =>
      previous?.filter((entry) => entry.sessionId !== item.sessionId),
    );
    setNotice(`Đã đăng xuất ${item.device}.`);
  }

  if (loadError && !items) {
    return (
      <ErrorState
        title="Chưa tải được danh sách thiết bị"
        description={failureMessage(loadError)}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Thử lại
          </Button>
        }
      />
    );
  }

  if (!items) {
    return (
      <ul className="flex flex-col gap-3" aria-busy="true">
        {[0, 1, 2].map((key) => (
          <li key={key}>
            <Skeleton className="h-[72px] w-full rounded-card" />
          </li>
        ))}
      </ul>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<DevicesIcon size={24} aria-hidden="true" />}
        title="Không còn thiết bị nào đăng nhập"
        description="Lần sau bạn đăng nhập, thiết bị đó sẽ hiện ở đây."
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p
        role="status"
        className="text-[length:var(--text-15)] text-fg-muted empty:hidden"
      >
        {notice}
      </p>
      <ul className="flex flex-col divide-y divide-border rounded-card border border-border">
        {items.map((item) => (
          <li
            key={item.sessionId}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="truncate font-medium text-fg">{item.device}</p>
              <p className="text-[length:var(--text-13)] text-fg-muted tabular-nums">
                {item.current ? (
                  <span className="font-medium text-accent-ink">
                    Thiết bị này ·{' '}
                  </span>
                ) : null}
                {formatSignedIn(item.createdAt)}
              </p>
            </div>
            <Button
              size="sm"
              variant={item.current ? 'secondary' : 'ghost'}
              pending={busy === item.sessionId}
              disabled={busy !== undefined && busy !== item.sessionId}
              className="shrink-0 whitespace-nowrap"
              onClick={() => void revoke(item)}
              aria-label={`Đăng xuất ${item.device}`}
            >
              Đăng xuất
            </Button>
          </li>
        ))}
      </ul>
      {nextCursor ? (
        <Button
          variant="secondary"
          className="self-center"
          onClick={() => void load(nextCursor)}
        >
          Xem thêm thiết bị
        </Button>
      ) : null}
      {loadError ? (
        <p role="alert" className="text-[length:var(--text-15)] text-danger">
          {failureMessage(loadError)}
        </p>
      ) : null}
    </div>
  );
}
