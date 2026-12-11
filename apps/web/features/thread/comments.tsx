'use client';

import {
  ArrowBendDownRightIcon,
  MaskHappyIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import { useId, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { p1Client, useAccount } from '@/features/auth';
import { P1Error } from '@/shared/api/p1-client';
import type { CommentItem, Page, PostItem } from '@/shared/api/p1-client';
import { fullTime, relativeTime } from '@/shared/lib/time';
import { Avatar, Button, ErrorState, Skeleton } from '@/shared/ui';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';

const commentsKey = (postId: string) => ['comments', postId] as const;
const repliesKey = (commentId: string) => ['replies', commentId] as const;

type Draft = {
  key: string;
  body: string;
  anonymous: boolean;
  parentId?: string;
  /** Bình luận cấp 1 chứa luồng trả lời, để hiện bản nháp đúng chỗ. */
  threadId?: string;
  failed?: boolean;
};

/** Tên hiện trên bình luận. Bình luận ẩn danh chỉ có nhãn do server cấp. */
function commentName(item: CommentItem) {
  if (item.removed) return 'Bình luận đã gỡ';
  if (item.anonymousLabel?.kind === 'post_author') return 'Tác giả';
  if (item.anonymousLabel?.kind === 'alias')
    return 'Ẩn danh ' + item.anonymousLabel.number;
  if (item.anonymous) return 'Ẩn danh';
  return item.author?.displayName ?? 'Thành viên';
}

function flatten(data: InfiniteData<Page<CommentItem>> | undefined) {
  const seen = new Set<string>();
  const items: CommentItem[] = [];
  for (const page of data?.pages ?? [])
    for (const item of page.items)
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
  return items;
}

function CommentRow({
  item,
  onReply,
  onDelete,
  pending,
}: {
  item: CommentItem;
  onReply?: (item: CommentItem) => void;
  onDelete?: (item: CommentItem) => void;
  pending?: string;
}) {
  const name = commentName(item);
  return (
    <article className="comment" data-removed={item.removed || undefined}>
      {item.anonymous || item.removed ? (
        <Avatar size="sm" anonymous />
      ) : (
        <Avatar size="sm" name={name} />
      )}
      <div className="comment-main">
        <header className="comment-heading">
          <strong
            className={
              item.anonymousLabel?.kind === 'post_author'
                ? 'is-author'
                : undefined
            }
          >
            {name}
          </strong>
          {pending ? (
            <span className="comment-meta">{pending}</span>
          ) : (
            <time
              className="comment-meta"
              dateTime={item.createdAt}
              title={fullTime(item.createdAt)}
            >
              {relativeTime(item.createdAt)}
            </time>
          )}
        </header>
        {!item.removed && <p className="comment-body">{item.body}</p>}
        {!pending && !item.removed && (
          <div className="comment-actions">
            {onReply && (
              <button type="button" onClick={() => onReply(item)}>
                Trả lời
              </button>
            )}
            {item.mine && onDelete && (
              <button type="button" onClick={() => onDelete(item)}>
                <TrashIcon size={14} aria-hidden="true" /> Xoá
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

function Replies({
  parent,
  onReply,
  onDelete,
  drafts,
  retry,
}: {
  parent: CommentItem;
  onReply: (item: CommentItem) => void;
  onDelete: (item: CommentItem) => void;
  drafts: Draft[];
  retry: (draft: Draft) => void;
}) {
  const [open, setOpen] = useState(false);
  const query = useInfiniteQuery({
    queryKey: repliesKey(parent.id),
    queryFn: ({ pageParam, signal }) =>
      p1Client.replies(parent.id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: open,
  });
  const replies = flatten(query.data);
  const mine = drafts.filter((draft) => draft.threadId === parent.id);
  if (parent.replyCount === 0 && mine.length === 0 && replies.length === 0)
    return null;

  return (
    <div className="replies">
      {!open && parent.replyCount > 0 && (
        <button
          type="button"
          className="replies-toggle"
          onClick={() => setOpen(true)}
        >
          <ArrowBendDownRightIcon size={16} aria-hidden="true" />
          Xem {parent.replyCount} trả lời
        </button>
      )}
      {open && query.isPending && <Skeleton className="h-10 w-full" />}
      {replies.map((reply) => (
        <CommentRow
          key={reply.id}
          item={reply}
          onReply={onReply}
          onDelete={onDelete}
        />
      ))}
      {query.hasNextPage && (
        <button
          type="button"
          className="replies-toggle"
          onClick={() => void query.fetchNextPage()}
        >
          Xem thêm trả lời
        </button>
      )}
      {mine.map((draft) => (
        <DraftRow key={draft.key} draft={draft} retry={retry} />
      ))}
    </div>
  );
}

function DraftRow({
  draft,
  retry,
}: {
  draft: Draft;
  retry: (draft: Draft) => void;
}) {
  return (
    <div className="comment is-draft">
      <Avatar size="sm" anonymous />
      <div className="comment-main">
        <p className="comment-body">{draft.body}</p>
        <p className="comment-meta" role={draft.failed ? 'alert' : 'status'}>
          {draft.failed ? (
            <>
              Chưa gửi được ·{' '}
              <button
                type="button"
                className="inline-action"
                onClick={() => retry(draft)}
              >
                Thử lại
              </button>
            </>
          ) : (
            'Đang gửi…'
          )}
        </p>
      </div>
    </div>
  );
}

export function Comments({ post }: { post: PostItem }) {
  const client = useQueryClient();
  const account = useAccount();
  const inputId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState('');
  const [anonymous, setAnonymous] = useState(post.anonymous);
  const [replyTo, setReplyTo] = useState<CommentItem>();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [confirm, setConfirm] = useState<CommentItem>();
  const query = useInfiniteQuery({
    queryKey: commentsKey(post.id),
    queryFn: ({ pageParam, signal }) =>
      p1Client.comments(post.id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const comments = useMemo(() => flatten(query.data), [query.data]);
  const name =
    (account.status === 'ready' && account.account.displayName) || 'Bạn';

  function startReply(item: CommentItem) {
    setReplyTo(item);
    input.current?.focus();
  }

  // Trả lời một trả lời vẫn nằm trong luồng của bình luận cấp 1 (docs/api/p1-slice.md).
  const threadOf = (item: CommentItem) => item.parentId ?? item.id;

  async function send(draft: Draft) {
    setDrafts((previous) => [
      ...previous.filter((item) => item.key !== draft.key),
      { ...draft, failed: false },
    ]);
    try {
      await p1Client.createComment(post.id, {
        body: draft.body,
        anonymous: draft.anonymous,
        parentId: draft.parentId,
      });
      setDrafts((previous) =>
        previous.filter((item) => item.key !== draft.key),
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: commentsKey(post.id) }),
        client.invalidateQueries({ queryKey: ['post', post.id] }),
        draft.threadId
          ? client.invalidateQueries({ queryKey: repliesKey(draft.threadId) })
          : undefined,
      ]);
    } catch (cause) {
      setDrafts((previous) =>
        previous.map((item) =>
          item.key === draft.key ? { ...item, failed: true } : item,
        ),
      );
      if (cause instanceof P1Error && cause.status === 400)
        toast.error('Bình luận chưa hợp lệ. Kiểm tra nội dung rồi thử lại.');
    }
  }

  async function remove(item: CommentItem) {
    setConfirm(undefined);
    try {
      await p1Client.deleteComment(item.id);
      toast('Đã xoá bình luận.');
      void client.invalidateQueries({ queryKey: commentsKey(post.id) });
      void client.invalidateQueries({ queryKey: ['post', post.id] });
      if (item.parentId)
        void client.invalidateQueries({ queryKey: repliesKey(item.parentId) });
    } catch {
      toast.error('Chưa xoá được bình luận, bạn thử lại nhé.');
    }
  }

  return (
    <section
      id="comments"
      className="comments"
      aria-labelledby="comments-title"
      tabIndex={-1}
    >
      <h2 id="comments-title" className="section-title">
        Bình luận{post.commentCount ? ' · ' + post.commentCount : ''}
      </h2>

      <form
        className="comment-form"
        onSubmit={(event) => {
          event.preventDefault();
          const text = body.trim();
          if (!text) return;
          void send({
            key: crypto.randomUUID(),
            body: text,
            anonymous: post.anonymous && anonymous,
            parentId: replyTo?.id,
            threadId: replyTo ? threadOf(replyTo) : undefined,
          });
          setBody('');
          setReplyTo(undefined);
        }}
      >
        {replyTo && (
          <p className="comment-replying">
            Đang trả lời <strong>{commentName(replyTo)}</strong>
            <button
              type="button"
              className="inline-action"
              onClick={() => setReplyTo(undefined)}
            >
              Huỷ
            </button>
          </p>
        )}
        <label htmlFor={inputId} className="sr-only">
          Viết bình luận
        </label>
        <div className="comment-input">
          {post.anonymous && anonymous ? (
            <Avatar size="sm" anonymous />
          ) : (
            <Avatar size="sm" name={name} />
          )}
          <textarea
            id={inputId}
            ref={input}
            rows={1}
            value={body}
            placeholder={
              post.anonymous && anonymous
                ? 'Bình luận ẩn danh…'
                : 'Viết bình luận…'
            }
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <Button type="submit" size="sm" disabled={!body.trim()}>
            Gửi
          </Button>
        </div>
        {post.anonymous && (
          <label className="switch-row">
            <input
              type="checkbox"
              role="switch"
              checked={anonymous}
              onChange={(event) => setAnonymous(event.target.checked)}
            />
            <MaskHappyIcon size={16} aria-hidden="true" />
            Ẩn tên khi bình luận
          </label>
        )}
      </form>

      {query.isPending && (
        <div aria-busy="true" className="comment-list">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {query.isError && comments.length === 0 && (
        <ErrorState
          title="Chưa tải được bình luận"
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      {query.isSuccess && comments.length === 0 && drafts.length === 0 && (
        <p className="comments-empty">
          Chưa có bình luận nào. Bạn mở lời trước nhé.
        </p>
      )}
      <div className="comment-list">
        {comments.map((item) => (
          <div key={item.id} className="comment-thread">
            <CommentRow
              item={item}
              onReply={startReply}
              onDelete={setConfirm}
            />
            <Replies
              parent={item}
              onReply={startReply}
              onDelete={setConfirm}
              drafts={drafts}
              retry={(draft) => void send(draft)}
            />
          </div>
        ))}
        {drafts
          .filter((draft) => !draft.threadId)
          .map((draft) => (
            <DraftRow
              key={draft.key}
              draft={draft}
              retry={(item) => void send(item)}
            />
          ))}
        {query.hasNextPage && (
          <Button variant="ghost" onClick={() => void query.fetchNextPage()}>
            Xem thêm bình luận
          </Button>
        )}
      </div>
      {confirm && (
        <ConfirmDialog
          title="Xoá bình luận này?"
          description="Bình luận sẽ biến mất. Bạn không thể hoàn tác."
          confirmLabel="Xoá bình luận"
          onClose={() => setConfirm(undefined)}
          onConfirm={() => void remove(confirm)}
        />
      )}
    </section>
  );
}
