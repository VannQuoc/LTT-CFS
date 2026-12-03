'use client';

import { ChatsCircleIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { p1Client, useAccount } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import type { CreatePost, PostItem } from '@/shared/api/p1-client';
import { useCursorPage } from '@/shared/model/use-cursor-page';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { Composer } from './composer';
import { FeedPost } from './feed-post';

type Notice = { message: string; anchor?: string; error?: boolean };

export function Feed() {
  const account = useAccount();
  const { items, setItems, nextCursor, loading, error, load } = useCursorPage(
    p1Client.feed,
  );
  const [onlyConfessions, setOnlyConfessions] = useState(false);
  const [pending, setPending] = useState<PostItem>();
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  const [confirm, setConfirm] = useState<PostItem>();
  const [notice, setNotice] = useState<Notice>();
  const sentinel = useRef<HTMLDivElement>(null);
  const shipping = useRef(false);
  const list = pending ? [pending, ...items] : items;
  const visible = list.filter(
    (item) => !removed.has(item.id) && (!onlyConfessions || item.anonymous),
  );

  useEffect(() => {
    if (
      !sentinel.current ||
      !nextCursor ||
      loading ||
      error ||
      typeof IntersectionObserver === 'undefined'
    )
      return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) void load(nextCursor);
      },
      { rootMargin: '280px 0px' },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [error, load, loading, nextCursor]);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function publish(input: CreatePost) {
    if (shipping.current) return false;
    shipping.current = true;
    setNotice(undefined);
    const temp = {
      id: crypto.randomUUID(),
      body: input.body,
      createdAt: new Date().toISOString(),
      mine: true,
    };
    if (!input.anonymous) setOnlyConfessions(false);
    setPending(
      input.anonymous
        ? { ...temp, anonymous: true, author: null }
        : {
            ...temp,
            anonymous: false,
            author: {
              id: '',
              displayName:
                (account.status === 'ready' && account.account.displayName) ||
                'Bạn',
            },
          },
    );
    try {
      const saved = await p1Client.createPost(input);
      setItems((previous) => [
        saved,
        ...previous.filter(({ id }) => id !== saved.id),
      ]);
      setNotice({
        message: saved.anonymous ? 'Đã gửi confession.' : 'Đã đăng bài viết.',
        anchor: 'post-' + saved.id,
      });
      return true;
    } catch (cause) {
      const invalid =
        cause instanceof P1Error &&
        (cause.status === 400 || cause.status === 422);
      setNotice({
        message: invalid
          ? 'Nội dung chưa hợp lệ. Kiểm tra độ dài bài viết rồi gửi lại.'
          : 'Chưa gửi được. Bản nháp vẫn còn, bạn thử lại nhé.',
        error: true,
      });
      return false;
    } finally {
      shipping.current = false;
      setPending(undefined);
    }
  }

  async function remove(item: PostItem) {
    setConfirm(undefined);
    if (!item.mine) return;
    setNotice(undefined);
    setRemoved((previous) => new Set(previous).add(item.id));
    try {
      await p1Client.deletePost(item.id);
      setNotice({ message: 'Đã xoá bài viết.' });
    } catch (cause) {
      if (cause instanceof P1Error && cause.status === 404) {
        setNotice({ message: 'Bài viết đã được gỡ.' });
        return;
      }
      setRemoved((previous) => {
        const next = new Set(previous);
        next.delete(item.id);
        return next;
      });
      setNotice({
        message: 'Chưa xoá được bài viết. Bạn thử lại nhé.',
        error: true,
      });
    }
  }

  return (
    <main className="feed-page" aria-labelledby="feed-title">
      <div className="feed-header">
        <h1 id="feed-title">Bảng tin</h1>
        <div className="feed-tabs" role="group" aria-label="Lọc bảng tin">
          <button
            type="button"
            aria-pressed={!onlyConfessions}
            onClick={() => setOnlyConfessions(false)}
          >
            Dành cho bạn
          </button>
          <button
            type="button"
            aria-pressed={onlyConfessions}
            onClick={() => setOnlyConfessions(true)}
          >
            Confession
          </button>
        </div>
      </div>
      <Composer
        locked={pending !== undefined}
        publish={publish}
        announce={(message) => setNotice({ message })}
      />
      <section
        aria-label={onlyConfessions ? 'Confession' : 'Bài viết mới'}
        className="feed-list"
        aria-busy={loading}
      >
        {visible.map((item) => (
          <FeedPost
            key={item.id}
            item={item}
            pending={item.id === pending?.id}
            action={
              item.mine &&
              item.id !== pending?.id && (
                <button
                  type="button"
                  className="post-action"
                  onClick={() => setConfirm(item)}
                >
                  <TrashIcon size={16} aria-hidden="true" /> Xoá{' '}
                  {item.anonymous ? 'confession' : 'bài'}
                </button>
              )
            }
          />
        ))}
        {loading && (
          <div className="feed-loading" aria-label="Đang tải bài viết">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {error && (
          <ErrorState
            title="Chưa tải được bài viết"
            description="Kiểm tra kết nối rồi thử lại nhé."
            action={
              <Button
                variant="secondary"
                onClick={() => void load(error.cursor)}
              >
                Thử lại
              </Button>
            }
          />
        )}
        {!loading && !error && !nextCursor && visible.length === 0 && (
          <EmptyState
            icon={<ChatsCircleIcon size={24} aria-hidden="true" />}
            title={
              onlyConfessions
                ? 'Chưa có confession nào'
                : 'Bảng tin chưa có bài viết'
            }
            description="Bạn có thể bắt đầu câu chuyện bằng ô viết bài phía trên."
          />
        )}
        {nextCursor && !error && (
          <div ref={sentinel} className="load-more">
            <Button
              variant="secondary"
              pending={loading}
              onClick={() => void load(nextCursor)}
            >
              Xem thêm bài viết
            </Button>
          </div>
        )}
      </section>
      {notice && (
        <div role={notice.error ? 'alert' : 'status'} className="toast">
          {notice.message}{' '}
          {notice.anchor && <a href={'#' + notice.anchor}>Xem</a>}
          {notice.error && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setNotice(undefined)}
            >
              Đóng
            </Button>
          )}
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title={
            confirm.anonymous ? 'Xoá confession này?' : 'Xoá bài viết này?'
          }
          description="Bài sẽ biến mất khỏi bảng tin. Bạn không thể hoàn tác."
          confirmLabel={confirm.anonymous ? 'Xoá confession' : 'Xoá bài'}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => void remove(confirm)}
        />
      )}
    </main>
  );
}
