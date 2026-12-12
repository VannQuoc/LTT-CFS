'use client';

import {
  ArticleIcon,
  EyeSlashIcon,
  MaskHappyIcon,
  UserIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { p1Client } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import type {
  AdminStats,
  AdminStatus,
  AdminUser,
} from '@/shared/api/p1-client';
import { useCursorPage } from '@/shared/model/use-cursor-page';
import { Button, EmptyState, ErrorState, Input, Skeleton } from '@/shared/ui';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { AppliedSummary, EmergencyPanel } from './settings/system-views';

const metrics = [
  { key: 'users', label: 'Người dùng', Icon: UsersIcon },
  { key: 'posts', label: 'Bài viết', Icon: ArticleIcon },
  { key: 'postsToday', label: 'Bài viết hôm nay', Icon: ArticleIcon },
  { key: 'hiddenPosts', label: 'Bài viết đang ẩn', Icon: EyeSlashIcon },
] as const;
const numberFormat = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' });

function adminMessage(cause: unknown, fallback: string) {
  if (
    cause instanceof P1Error &&
    (cause.status === 401 || cause.status === 403)
  ) {
    return 'Phiên này chưa đủ quyền. Bạn kiểm tra quyền hoặc xác thực lại rồi thử lại.';
  }
  return fallback;
}

function AdminError({
  cause,
  action,
  title,
}: {
  cause: unknown;
  action: () => void;
  title: string;
}) {
  return (
    <ErrorState
      title={title}
      description={adminMessage(cause, 'Kiểm tra kết nối rồi thử lại.')}
      action={
        <Button variant="secondary" onClick={action}>
          Thử lại
        </Button>
      }
    />
  );
}

export function AdminOverview() {
  const [stats, setStats] = useState<AdminStats>();
  const [error, setError] = useState<{ cause: unknown }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void p1Client.stats(controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setStats(value);
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setError({ cause });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  return (
    <>
      <header className="admin-page-head">
        <h1>Tổng quan</h1>
        <AppliedSummary />
      </header>
      <EmergencyPanel />
      <h2 className="admin-section-title">Số liệu</h2>
      {error ? (
        <AdminError
          cause={error.cause}
          title="Chưa tải được số liệu"
          action={() => {
            setError(undefined);
            setAttempt((previous) => previous + 1);
          }}
        />
      ) : (
        <dl className="admin-metrics" aria-busy={!stats}>
          {metrics.map(({ key, label, Icon }) => (
            <div className="admin-metric" key={key}>
              <dt>
                <Icon size={20} aria-hidden="true" /> {label}
              </dt>
              <dd>
                {stats ? (
                  numberFormat.format(stats[key])
                ) : (
                  <Skeleton className="h-9 w-16" />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

export function AdminPosts() {
  const [status, setStatus] = useState<AdminStatus>('visible');
  return (
    <>
      <h1>Bài viết</h1>
      <div
        className="feed-tabs"
        role="group"
        aria-label="Lọc trạng thái bài viết"
      >
        <button
          type="button"
          aria-pressed={status === 'visible'}
          onClick={() => setStatus('visible')}
        >
          Đang hiện
        </button>
        <button
          type="button"
          aria-pressed={status === 'hidden'}
          onClick={() => setStatus('hidden')}
        >
          Đã ẩn
        </button>
      </div>
      <AdminPostList key={status} status={status} />
    </>
  );
}

function AdminPostList({ status }: { status: AdminStatus }) {
  const request = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      p1Client.adminPosts(status, cursor, signal),
    [status],
  );
  const page = useCursorPage(request);
  const [busy, setBusy] = useState<string>();
  const [changed, setChanged] = useState<string[]>([]);
  const [undo, setUndo] = useState<string>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const changeInFlight = useRef(false);
  const items = page.items.filter((item) => !changed.includes(item.id));
  const next: AdminStatus = status === 'visible' ? 'hidden' : 'visible';

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => {
      setNotice(undefined);
      setUndo(undefined);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function moderate(id: string, destination: AdminStatus) {
    if (changeInFlight.current) return;
    changeInFlight.current = true;
    setNotice(undefined);
    setBusy(id);
    try {
      await p1Client.setPostStatus(id, destination);
      if (destination === status) {
        setChanged((previous) => previous.filter((entry) => entry !== id));
        setUndo(undefined);
      } else {
        setChanged((previous) => [...previous, id]);
        setUndo(id);
      }
      setNotice({
        text:
          destination === 'hidden'
            ? 'Đã ẩn bài viết.'
            : 'Đã khôi phục bài viết.',
      });
    } catch (cause) {
      setNotice({
        text: adminMessage(
          cause,
          'Chưa cập nhật được bài viết. Bạn thử lại nhé.',
        ),
        error: true,
      });
    } finally {
      changeInFlight.current = false;
      setBusy(undefined);
    }
  }

  return (
    <section
      aria-label={
        status === 'visible' ? 'Bài viết đang hiện' : 'Bài viết đã ẩn'
      }
      aria-busy={page.loading}
    >
      {items.length > 0 && (
        <ul className="admin-list">
          {items.map((item) => (
            <li className="admin-row" key={item.id}>
              <div className="admin-row-text">
                <p className="admin-row-meta">
                  {item.anonymous ? (
                    <>
                      <MaskHappyIcon size={20} aria-hidden="true" /> Confession
                    </>
                  ) : (
                    <>
                      <UserIcon size={20} aria-hidden="true" />{' '}
                      {item.author?.displayName ?? 'Thành viên'}
                    </>
                  )}
                  <time dateTime={item.createdAt}>
                    {dateFormat.format(new Date(item.createdAt))}
                  </time>
                </p>
                <p className="post-body">{item.body}</p>
              </div>
              <Button
                variant="secondary"
                pending={busy === item.id}
                disabled={busy !== undefined}
                onClick={() => void moderate(item.id, next)}
              >
                {next === 'hidden' ? 'Ẩn bài' : 'Khôi phục'}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AdminPageStatus
        {...page}
        empty={items.length === 0}
        emptyTitle={
          status === 'visible'
            ? 'Chưa có bài viết đang hiện'
            : 'Chưa có bài viết bị ẩn'
        }
      />
      {notice && (
        <div className="toast" role={notice.error ? 'alert' : 'status'}>
          {notice.text}
          {undo && (
            <Button
              variant="ghost"
              size="sm"
              pending={busy === undo}
              onClick={() => void moderate(undo, status)}
            >
              Hoàn tác
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function AdminUsers() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  return (
    <>
      <h1>Người dùng</h1>
      <form
        className="admin-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
        }}
      >
        <Input
          label="Tìm theo tên hoặc email"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="submit" variant="secondary">
          Tìm
        </Button>
        {query && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch('');
              setQuery('');
            }}
          >
            Bỏ lọc
          </Button>
        )}
      </form>
      <AdminUserList key={query} query={query} />
    </>
  );
}

function AdminUserList({ query }: { query: string }) {
  const request = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      p1Client.adminUsers(query, cursor, signal),
    [query],
  );
  const page = useCursorPage(request);
  const [target, setTarget] = useState<AdminUser>();
  const [busy, setBusy] = useState<string>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  async function revoke(user: AdminUser) {
    if (busy) return;
    setTarget(undefined);
    setBusy(user.id);
    setNotice(undefined);
    try {
      await p1Client.revokeSessions(user.id);
      setNotice({ text: 'Đã thu hồi phiên của ' + user.displayName + '.' });
    } catch (cause) {
      setNotice({
        text: adminMessage(cause, 'Chưa thu hồi được phiên. Bạn thử lại nhé.'),
        error: true,
      });
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <section aria-label="Danh sách người dùng" aria-busy={page.loading}>
      {notice && (
        <p className="admin-notice" role={notice.error ? 'alert' : 'status'}>
          {notice.text}
        </p>
      )}
      {page.items.length > 0 && (
        <ul className="admin-list">
          {page.items.map((user) => (
            <li className="admin-row" key={user.id}>
              <div className="admin-row-text">
                <p className="admin-user-name">{user.displayName}</p>
                <p className="admin-row-meta">{user.email}</p>
                <p className="admin-row-meta">
                  {user.systemAdmin ? 'Quản trị hệ thống' : 'Thành viên'}
                  {user.disabled && ' · Đã vô hiệu hoá'} ·{' '}
                  <time dateTime={user.createdAt}>
                    {dateFormat.format(new Date(user.createdAt))}
                  </time>
                </p>
              </div>
              <Button
                variant="secondary"
                pending={busy === user.id}
                disabled={busy !== undefined}
                onClick={() => setTarget(user)}
              >
                Thu hồi phiên
              </Button>
            </li>
          ))}
        </ul>
      )}
      <AdminPageStatus
        {...page}
        empty={page.items.length === 0}
        emptyTitle="Chưa tìm thấy người dùng"
      />
      {target && (
        <ConfirmDialog
          title="Thu hồi mọi phiên đăng nhập?"
          description={
            target.displayName +
            ' sẽ phải đăng nhập lại trên các thiết bị đang dùng.'
          }
          confirmLabel="Thu hồi phiên"
          onClose={() => setTarget(undefined)}
          onConfirm={() => void revoke(target)}
        />
      )}
    </section>
  );
}

function AdminPageStatus({
  loading,
  error,
  nextCursor,
  load,
  empty,
  emptyTitle,
}: {
  loading: boolean;
  error?: { cause: unknown; cursor?: string };
  nextCursor: string | null;
  load: (cursor?: string) => Promise<void>;
  empty: boolean;
  emptyTitle: string;
}) {
  if (error)
    return (
      <AdminError
        cause={error.cause}
        title="Chưa tải được danh sách"
        action={() => void load(error.cursor)}
      />
    );
  if (loading)
    return (
      <div className="feed-loading">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  if (nextCursor)
    return (
      <div className="load-more">
        <Button variant="secondary" onClick={() => void load(nextCursor)}>
          Xem thêm
        </Button>
      </div>
    );
  if (empty) return <EmptyState title={emptyTitle} />;
  return null;
}
