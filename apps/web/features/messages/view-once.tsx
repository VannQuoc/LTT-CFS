'use client';

import { NumberCircleOneIcon, XIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { messagingClient } from '@/features/auth';
import type { ChatMessage } from '@/shared/api/messaging-client';
import { P1Error } from '@/shared/api/p1-client';

// Tin đã mở trong tab này. Server khoá lần mở theo phiên; dấu cục bộ chỉ để
// giao diện không mời mở lại khi server chưa trả `viewOnceState`.
const openedKey = 'ltt-view-once-opened';
function readOpened(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(openedKey) ?? '[]') as string[];
  } catch {
    return [];
  }
}
function markOpened(id: string) {
  try {
    sessionStorage.setItem(
      openedKey,
      JSON.stringify([...readOpened().filter((item) => item !== id), id]),
    );
  } catch {
    // Không lưu được thì chỉ mất dấu khi tải lại trang.
  }
}

const senderText = {
  unopened: 'Chưa mở',
  opened: 'Đã mở',
  expired: 'Đã hết hạn',
} as const;

/** Ảnh xem một lần: người nhận mở một lần, ảnh không bao giờ hiện trong danh sách. */
export function ViewOnceMessage({
  conversationId,
  message,
  mine,
}: {
  conversationId: string;
  message: ChatMessage;
  mine: boolean;
}) {
  const [local, setLocal] = useState<'opened' | null>(null);
  const [pending, setPending] = useState(false);
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (readOpened().includes(message.id)) setLocal('opened');
  }, [message.id]);

  if (mine)
    return (
      <span className="chat-once" data-state={message.viewOnceState}>
        <NumberCircleOneIcon size={18} aria-hidden="true" />
        Ảnh xem một lần
        {message.viewOnceState && (
          <span className="chat-once-state">
            · {senderText[message.viewOnceState]}
          </span>
        )}
      </span>
    );

  const state = local ?? message.viewOnceState ?? 'unopened';
  if (state !== 'unopened')
    return (
      <span className="chat-once" data-state={state}>
        <NumberCircleOneIcon size={18} aria-hidden="true" />
        {state === 'expired' ? 'Ảnh xem một lần đã hết hạn' : 'Đã mở ảnh'}
      </span>
    );

  async function open() {
    if (pending) return;
    setPending(true);
    try {
      const result = await messagingClient.openOnce(conversationId, message.id);
      markOpened(message.id);
      setUrl(result.url);
    } catch (cause) {
      if (cause instanceof P1Error && cause.status === 404) {
        markOpened(message.id);
        setLocal('opened');
        toast('Ảnh này đã được mở hoặc đã hết hạn.');
      } else toast.error('Chưa mở được ảnh, thử lại nhé.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="chat-once"
        data-state="unopened"
        aria-busy={pending || undefined}
        onClick={() => void open()}
      >
        <NumberCircleOneIcon size={18} weight="fill" aria-hidden="true" />
        {pending ? 'Đang mở…' : 'Mở ảnh xem một lần'}
      </button>
      {url && (
        <OnceViewer
          url={url}
          onClose={() => {
            setUrl(undefined);
            setLocal('opened');
          }}
        />
      )}
    </>
  );
}

function OnceViewer({ url, onClose }: { url: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement;
    node?.showModal();
    return () => {
      node?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="once-viewer"
      aria-label="Ảnh xem một lần"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <img
        src={url}
        alt="Ảnh xem một lần"
        draggable={false}
        onContextMenu={(event) => event.preventDefault()}
      />
      <p className="once-viewer-note">Đóng lại là ảnh không mở lại được nữa.</p>
      <button
        type="button"
        className="icon-control once-viewer-close"
        aria-label="Đóng ảnh"
        autoFocus
        onClick={onClose}
      >
        <XIcon size={22} aria-hidden="true" />
      </button>
    </dialog>
  );
}
