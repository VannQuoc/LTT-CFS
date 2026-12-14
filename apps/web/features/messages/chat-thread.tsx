'use client';

import {
  ArrowLeftIcon,
  ArrowCounterClockwiseIcon,
  DotsThreeIcon,
  ImageIcon,
  NumberCircleOneIcon,
  PaperPlaneRightIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { messagingClient } from '@/features/auth';
import { useImageUpload } from '@/features/media';
import { acceptedImages } from '@/features/media/use-image-upload';
import type { ChatMessage, Conversation } from '@/shared/api/messaging-client';
import { P1Error } from '@/shared/api/p1-client';
import { fullTime } from '@/shared/lib/time';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog';
import { ConversationAvatar } from './inbox';
import {
  clockTime,
  conversationName,
  dayLabel,
  isMuted,
  receiptText,
  senderName,
} from './model';
import { ThreadOptions } from './thread-options';
import { useThread } from './use-thread';
import { ViewOnceMessage } from './view-once';
import type { Pending } from './use-thread';

function sendError(cause: unknown, viewOnce?: boolean) {
  if (viewOnce && cause instanceof P1Error && cause.status === 404)
    return 'Ảnh xem một lần chưa được mở trên hệ thống.';
  if (cause instanceof P1Error && cause.status === 403)
    return 'Bạn chưa nhắn được cho người này.';
  if (cause instanceof P1Error && cause.status === 400)
    return 'Tin nhắn quá dài hoặc không hợp lệ.';
  if (cause instanceof P1Error && cause.status === 429)
    return 'Bạn gửi nhanh quá, chờ một chút nhé.';
  return 'Chưa gửi được, bấm để gửi lại.';
}

function MessageImage({
  conversationId,
  message,
}: {
  conversationId: string;
  message: ChatMessage;
}) {
  const image = useQuery({
    queryKey: ['messaging', 'image', message.id],
    queryFn: ({ signal }) =>
      messagingClient.image(conversationId, message.id, signal),
    staleTime: 60_000,
    retry: false,
  });
  if (image.data)
    return (
      <img
        className="chat-image"
        src={image.data.url}
        alt="Ảnh trong tin nhắn"
      />
    );
  if (image.isPending) return <Skeleton className="chat-image" />;
  return <span className="chat-recalled">Ảnh không còn xem được</span>;
}

function Bubble({
  conversation,
  message,
  mine,
  showSender,
  onRecall,
}: {
  conversation: Conversation;
  message: ChatMessage;
  mine: boolean;
  showSender: boolean;
  onRecall: (message: ChatMessage) => void;
}) {
  const recalled = message.kind === 'recalled';
  return (
    <li className="chat-message" data-mine={mine || undefined}>
      {showSender && !mine && (
        <span className="chat-sender">
          {senderName(conversation, message.senderId)}
        </span>
      )}
      <div className="chat-bubble-row">
        <div className="chat-bubble" data-kind={message.kind}>
          {recalled ? (
            <span className="chat-recalled">
              {mine ? 'Bạn đã thu hồi tin nhắn' : 'Tin nhắn đã được thu hồi'}
            </span>
          ) : message.kind === 'image' && message.viewOnce ? (
            <ViewOnceMessage
              conversationId={conversation.id}
              message={message}
              mine={mine}
            />
          ) : message.kind === 'image' ? (
            <MessageImage conversationId={conversation.id} message={message} />
          ) : (
            <span className="chat-text">{message.text}</span>
          )}
          <time
            className="chat-time"
            dateTime={message.createdAt}
            title={fullTime(message.createdAt)}
          >
            {clockTime(message.createdAt)}
          </time>
        </div>
        {mine && !recalled && (
          <button
            type="button"
            className="icon-control chat-recall"
            aria-label="Thu hồi tin nhắn"
            title="Thu hồi"
            onClick={() => onRecall(message)}
          >
            <ArrowCounterClockwiseIcon size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </li>
  );
}

function PendingBubble({
  item,
  onRetry,
  onDiscard,
}: {
  item: Pending;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  return (
    <li className="chat-message" data-mine="" data-pending="">
      <div className="chat-bubble-row">
        <div className="chat-bubble" data-kind={item.input.kind}>
          {item.input.kind === 'text' ? (
            <span className="chat-text">{item.input.text}</span>
          ) : item.input.viewOnce ? (
            <span className="chat-once" data-state="sending">
              <NumberCircleOneIcon size={18} aria-hidden="true" />
              Ảnh xem một lần
            </span>
          ) : (
            item.preview && (
              <img
                className="chat-image"
                src={item.preview}
                alt="Ảnh đang gửi"
              />
            )
          )}
        </div>
      </div>
      {item.failed ? (
        <span className="chat-receipt chat-failed" role="alert">
          <WarningCircleIcon size={14} aria-hidden="true" />
          Chưa gửi được.
          <button type="button" className="inline-action" onClick={onRetry}>
            Gửi lại
          </button>
          <button type="button" className="inline-action" onClick={onDiscard}>
            Bỏ
          </button>
        </span>
      ) : (
        <span className="chat-receipt" role="status">
          Đang gửi…
        </span>
      )}
    </li>
  );
}

type Outgoing = {
  text?: string;
  mediaId?: string;
  preview?: string;
  viewOnce?: boolean;
};

/** Một ô tải ảnh: gửi ngay khi ảnh sẵn sàng, báo lỗi rồi dọn ô. */
function useSendWhenReady(
  upload: ReturnType<typeof useImageUpload>,
  viewOnce: boolean,
  onSend: (input: Outgoing) => Promise<unknown>,
  onSent: () => void,
) {
  const item = upload.items[0];
  const { remove } = upload;
  const sentFor = useRef<string>(undefined);
  useEffect(() => {
    if (!item) return;
    if (item.status === 'failed') {
      toast.error(item.error ?? 'Chưa tải được ảnh này.');
      remove(item.key);
      return;
    }
    if (item.status !== 'ready' || !item.id || sentFor.current === item.key)
      return;
    sentFor.current = item.key;
    onSent();
    void onSend({
      mediaId: item.id,
      preview: viewOnce ? undefined : item.preview,
      viewOnce,
    }).finally(() => remove(item.key));
  }, [item, onSend, onSent, remove, viewOnce]);
  return item;
}

function Composer({
  disabled,
  allowViewOnce,
  onSend,
  onTyping,
}: {
  disabled: boolean;
  /** Chỉ hội thoại trực tiếp đã nhận mới gửi được ảnh xem một lần (T30). */
  allowViewOnce: boolean;
  onTyping: (active: boolean) => void;
  onSend: (input: Outgoing) => Promise<unknown>;
}) {
  const [text, setText] = useState('');
  const [viewOnce, setViewOnce] = useState(false);
  const inputId = useId();
  const normal = useImageUpload('message', 1);
  const once = useImageUpload('view_once', 1);
  const reset = useCallback(() => setViewOnce(false), []);
  const normalItem = useSendWhenReady(normal, false, onSend, reset);
  const onceItem = useSendWhenReady(once, true, onSend, reset);
  const item = normalItem ?? onceItem;
  const oneShot = allowViewOnce && viewOnce;

  function submit() {
    const value = text.trim();
    if (!value || disabled) return;
    setText('');
    onTyping(false);
    void onSend({ text: value });
  }

  return (
    <form
      className="chat-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input
        id={inputId}
        type="file"
        accept={acceptedImages}
        className="sr-only"
        disabled={disabled || Boolean(item)}
        onChange={(event) => {
          if (event.target.files)
            (oneShot ? once : normal).add(event.target.files);
          event.target.value = '';
        }}
      />
      <label
        htmlFor={inputId}
        className="icon-control chat-attach"
        aria-label={
          item ? 'Đang tải ảnh' : oneShot ? 'Gửi ảnh xem một lần' : 'Gửi ảnh'
        }
        aria-disabled={disabled || Boolean(item) || undefined}
      >
        <ImageIcon size={22} aria-hidden="true" />
      </label>
      {allowViewOnce && (
        <button
          type="button"
          className="icon-control chat-once-toggle"
          aria-pressed={viewOnce}
          aria-label="Ảnh xem một lần"
          title={
            viewOnce
              ? 'Ảnh tiếp theo chỉ xem được một lần'
              : 'Bật để gửi ảnh xem một lần'
          }
          disabled={disabled || Boolean(item)}
          onClick={() => setViewOnce((value) => !value)}
        >
          <NumberCircleOneIcon
            size={22}
            weight={viewOnce ? 'fill' : 'regular'}
            aria-hidden="true"
          />
        </button>
      )}
      <textarea
        className="chat-input"
        rows={1}
        value={text}
        disabled={disabled}
        placeholder={
          item
            ? 'Đang tải ảnh…'
            : oneShot
              ? 'Chọn ảnh để gửi xem một lần'
              : 'Nhắn tin'
        }
        aria-label="Nội dung tin nhắn"
        onChange={(event) => {
          setText(event.target.value);
          onTyping(event.target.value.trim().length > 0);
        }}
        onBlur={() => onTyping(false)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submit();
          }
        }}
      />
      <button
        type="submit"
        className="chat-send"
        aria-label="Gửi"
        disabled={disabled || !text.trim()}
      >
        <PaperPlaneRightIcon size={20} weight="fill" aria-hidden="true" />
      </button>
    </form>
  );
}

function RequestBanner({
  name,
  onDecide,
}: {
  name: string;
  onDecide: (accept: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState<boolean>();
  return (
    <div className="chat-request" role="region" aria-label="Yêu cầu nhắn tin">
      <p>
        <strong>{name}</strong> muốn nhắn tin với bạn. Nhận thì hai bạn trò
        chuyện bình thường; từ chối thì người gửi không nhắn thêm được.
      </p>
      <div className="chat-request-actions">
        <Button
          pending={busy === true}
          disabled={busy !== undefined}
          onClick={async () => {
            setBusy(true);
            await onDecide(true);
            setBusy(undefined);
          }}
        >
          Nhận tin nhắn
        </Button>
        <Button
          variant="secondary"
          pending={busy === false}
          disabled={busy !== undefined}
          onClick={async () => {
            setBusy(false);
            await onDecide(false);
            setBusy(undefined);
          }}
        >
          Từ chối
        </Button>
      </div>
    </div>
  );
}

/** Một đoạn chat: tin mới ở dưới, tải tin cũ ở trên, ô soạn cố định đáy. */
export function ChatThread({ id }: { id: string }) {
  const router = useRouter();
  const thread = useThread(id);
  const [options, setOptions] = useState(false);
  const [confirmRecall, setConfirmRecall] = useState<ChatMessage>();
  const conversation = thread.conversation.data;
  const count = thread.messages.length + thread.pending.length;
  const lastSeq = thread.messages.at(-1)?.seq;

  // Giữ cuộn ở cuối khi có tin mới, trừ khi người dùng đang đọc tin cũ.
  const stick = useRef(true);
  useEffect(() => {
    const onScroll = () => {
      const root = document.documentElement;
      stick.current =
        root.scrollHeight - window.scrollY - window.innerHeight < 120;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    // Cuộn cả trang tới đáy: ô soạn và thanh dưới là lớp dính nên không dùng
    // scrollIntoView (tin cuối sẽ nằm dưới chúng).
    if (stick.current)
      window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [count, lastSeq]);

  const back = () =>
    window.history.length > 1 ? router.back() : router.push('/messages');

  if (thread.conversation.isError)
    return (
      <main className="page">
        <EmptyState
          title="Không mở được đoạn chat"
          description="Đoạn chat có thể đã bị xoá hoặc bạn không còn trong nhóm."
          action={
            <Button
              variant="secondary"
              onClick={() => router.push('/messages')}
            >
              Về hộp thư
            </Button>
          }
        />
      </main>
    );

  const name = conversation ? conversationName(conversation) : '';
  const myLast = [...thread.messages]
    .reverse()
    .find((item) => item.senderId === thread.self && item.kind !== 'recalled');

  return (
    <main className="chat-page" aria-label={name || 'Đoạn chat'}>
      <header className="chat-header">
        <button
          type="button"
          className="icon-control"
          aria-label="Quay lại"
          onClick={back}
        >
          <ArrowLeftIcon size={22} aria-hidden="true" />
        </button>
        {conversation ? (
          <>
            <ConversationAvatar conversation={conversation} />
            <span className="chat-header-text">
              <h1 className="chat-title">{name}</h1>
              {(thread.typing || thread.online || isMuted(conversation)) && (
                <span className="chat-subtitle" aria-live="polite">
                  {thread.typing
                    ? 'Đang soạn tin…'
                    : thread.online
                      ? 'Đang hoạt động'
                      : 'Đã tắt tiếng'}
                </span>
              )}
            </span>
            <button
              type="button"
              className="icon-control"
              aria-label="Tuỳ chọn đoạn chat"
              aria-haspopup="dialog"
              onClick={() => setOptions(true)}
            >
              <DotsThreeIcon size={24} weight="bold" aria-hidden="true" />
            </button>
          </>
        ) : (
          <Skeleton className="h-6 w-40" />
        )}
      </header>

      <div className="chat-scroll">
        {thread.loaded === 'pending' ? (
          <div className="chat-messages" aria-busy="true">
            <Skeleton className="h-10 w-48 self-start rounded-2xl" />
            <Skeleton className="h-10 w-40 self-end rounded-2xl" />
            <Skeleton className="h-10 w-56 self-start rounded-2xl" />
          </div>
        ) : thread.loaded === 'error' ? (
          <ErrorState
            title="Chưa tải được tin nhắn"
            description="Kiểm tra kết nối rồi thử lại nhé."
            action={
              <Button variant="secondary" onClick={() => void thread.reload()}>
                Thử lại
              </Button>
            }
          />
        ) : (
          <>
            {thread.hasOlder && (
              <div className="list-more">
                <Button
                  variant="ghost"
                  size="sm"
                  pending={thread.loadingOlder}
                  onClick={() => {
                    stick.current = false;
                    void thread.loadOlder();
                  }}
                >
                  Xem tin cũ hơn
                </Button>
              </div>
            )}
            {count === 0 && (
              <p className="chat-empty">Gửi lời chào đầu tiên nhé.</p>
            )}
            <ol
              className="chat-messages"
              aria-live="polite"
              aria-relevant="additions"
            >
              {conversation &&
                thread.messages.map((message, index) => {
                  const previous = thread.messages[index - 1];
                  const day = dayLabel(message.createdAt);
                  const newDay =
                    !previous || dayLabel(previous.createdAt) !== day;
                  const mine = message.senderId === thread.self;
                  return (
                    <Fragment key={message.seq}>
                      {newDay && (
                        <li className="chat-day" aria-hidden="true">
                          {day}
                        </li>
                      )}
                      <Bubble
                        conversation={conversation}
                        message={message}
                        mine={mine}
                        showSender={
                          conversation.type === 'group' &&
                          (newDay || previous?.senderId !== message.senderId)
                        }
                        onRecall={setConfirmRecall}
                      />
                      {myLast?.seq === message.seq &&
                        thread.pending.length === 0 && (
                          <li className="chat-receipt" data-mine="">
                            {receiptText(
                              message.seq,
                              thread.receipts,
                              thread.self,
                              conversation.type,
                            )}
                          </li>
                        )}
                    </Fragment>
                  );
                })}
              {thread.pending.map((item) => (
                <PendingBubble
                  key={item.clientMessageId}
                  item={item}
                  onRetry={() => void thread.retry(item)}
                  onDiscard={() => thread.discard(item.clientMessageId)}
                />
              ))}
            </ol>
          </>
        )}
      </div>

      <div className="chat-footer">
        {conversation?.state === 'incoming' ? (
          <RequestBanner
            name={name}
            onDecide={async (accept) => {
              try {
                await messagingClient.decide(id, accept);
                thread.patchConversation({
                  state: accept ? 'active' : 'rejected',
                });
                if (!accept) {
                  toast('Đã từ chối tin nhắn.');
                  router.push('/messages?tab=requests');
                }
              } catch {
                toast.error('Chưa xử lý được, bạn thử lại nhé.');
              }
            }}
          />
        ) : conversation?.state === 'left' ? (
          <p className="chat-closed">
            Bạn đã rời nhóm. Lịch sử vẫn giữ tới lúc bạn rời.
          </p>
        ) : conversation?.state === 'rejected' ? (
          <p className="chat-closed">Đoạn chat này không còn nhắn được.</p>
        ) : (
          <>
            {conversation?.state === 'outgoing' && (
              <p className="chat-closed">
                Tin đầu đã gửi. Bạn nhắn tiếp được khi người nhận đồng ý.
              </p>
            )}
            <Composer
              disabled={!conversation || conversation.state !== 'active'}
              allowViewOnce={
                conversation?.type === 'direct' &&
                conversation.state === 'active'
              }
              onTyping={thread.notifyTyping}
              onSend={async ({ text, mediaId, preview, viewOnce }) => {
                const clientMessageId = crypto.randomUUID();
                const result = await thread.send(
                  mediaId
                    ? {
                        kind: 'image',
                        clientMessageId,
                        mediaId,
                        ...(viewOnce ? { viewOnce: true as const } : {}),
                      }
                    : { kind: 'text', clientMessageId, text: text! },
                  preview,
                );
                if (result !== true) toast.error(sendError(result, viewOnce));
                stick.current = true;
              }}
            />
          </>
        )}
      </div>

      {conversation && (
        <ThreadOptions
          open={options}
          onOpenChange={setOptions}
          conversation={conversation}
          onChange={thread.patchConversation}
        />
      )}
      {confirmRecall && (
        <ConfirmDialog
          title="Thu hồi tin nhắn này?"
          description="Mọi người trong đoạn chat sẽ thấy tin đã được thu hồi. Chỉ thu hồi được trong ít phút sau khi gửi."
          confirmLabel="Thu hồi"
          onClose={() => setConfirmRecall(undefined)}
          onConfirm={async () => {
            const target = confirmRecall;
            setConfirmRecall(undefined);
            try {
              await thread.recall(target);
              toast('Đã thu hồi.');
            } catch (cause) {
              toast.error(
                cause instanceof P1Error && cause.status === 409
                  ? 'Đã quá thời gian thu hồi tin này.'
                  : 'Chưa thu hồi được, bạn thử lại nhé.',
              );
            }
          }}
        />
      )}
    </main>
  );
}
