'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messagingClient, tokenSubject, useSession } from '@/features/auth';
import type {
  ChatMessage,
  Conversation,
  SendInput,
} from '@/shared/api/messaging-client';
import { P1Error } from '@/shared/api/p1-client';
import { mergeMessages, pollMs } from './model';

export type Pending = {
  clientMessageId: string;
  input: SendInput;
  preview?: string;
  failed: boolean;
};

/** Tìm hội thoại qua danh sách (API chưa có tuyến đọc một hội thoại). */
async function findConversation(id: string, signal?: AbortSignal) {
  for (const archived of [false, true]) {
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const result = await messagingClient.conversations(
        { archived, cursor },
        signal,
      );
      const found = result.items.find((item) => item.id === id);
      if (found) return found;
      if (!result.nextCursor || result.nextCursor === cursor) break;
      cursor = result.nextCursor;
    }
  }
  throw new P1Error(404, 'p1.not_found');
}

export const conversationKey = (id: string) =>
  ['messaging', 'conversation', id] as const;

const visible = () =>
  typeof document === 'undefined' || document.visibilityState === 'visible';

/**
 * Trạng thái một đoạn chat: tin đã tải, tin đang gửi, đã xem của người khác.
 * Chưa có realtime nên hỏi tin mới theo nhịp khi tab đang mở.
 */
export function useThread(id: string) {
  const client = useQueryClient();
  const session = useSession();
  const self = session ? tokenSubject(session.accessToken) : undefined;
  const conversation = useQuery({
    queryKey: conversationKey(id),
    queryFn: ({ signal }) => findConversation(id, signal),
    retry: (count, error) =>
      !(error instanceof P1Error && error.status === 404) && count < 2,
  });
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [older, setOlder] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<'pending' | 'ready' | 'error'>(
    'pending',
  );
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [receipts, setReceipts] = useState<
    { userId: string; seen: number; delivered: number }[]
  >([]);
  const reported = useRef(0);
  const state = conversation.data?.state;
  const lastSeq = messages.at(-1)?.seq ?? 0;

  const loadLatest = useCallback(async () => {
    setLoaded('pending');
    try {
      const page = await messagingClient.messages(id, {});
      setMessages(mergeMessages([], page.items));
      setOlder(page.nextSeq);
      setLoaded('ready');
    } catch {
      setLoaded('error');
    }
  }, [id]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  async function loadOlder() {
    const first = messages[0]?.seq;
    if (!first || older === null) return;
    setLoadingOlder(true);
    try {
      const page = await messagingClient.messages(id, { before: first });
      setMessages((list) => mergeMessages(list, page.items));
      setOlder(page.nextSeq);
    } finally {
      setLoadingOlder(false);
    }
  }

  // Hỏi tin mới và đã xem theo nhịp; chỉ khi tab đang hiện.
  useEffect(() => {
    if (loaded !== 'ready') return;
    let stopped = false;
    async function tick() {
      if (!visible()) return;
      try {
        let after = lastSeq;
        for (let page = 0; page < 10 && !stopped; page += 1) {
          const result = await messagingClient.messages(id, { after });
          if (stopped || result.items.length === 0) break;
          setMessages((list) => mergeMessages(list, result.items));
          if (result.nextSeq === null) break;
          after = result.nextSeq;
        }
        const read = await messagingClient.receipts(id);
        if (!stopped) setReceipts(read.items);
      } catch {
        // Lần sau hỏi lại; lỗi mạng ngắn không cần báo.
      }
    }
    void tick();
    const timer = setInterval(() => void tick(), pollMs.thread);
    const onVisible = () => visible() && void tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, loaded, lastSeq]);

  // Báo đã nhận và đã xem khi đang mở đoạn chat; tin chờ chưa nhận thì không báo.
  useEffect(() => {
    if (state !== 'active' || !lastSeq || lastSeq <= reported.current) return;
    if (!visible()) return;
    reported.current = lastSeq;
    void messagingClient
      .markReceipt(id, { delivered: lastSeq, seen: lastSeq })
      .then(() =>
        client.invalidateQueries({ queryKey: ['messaging', 'conversations'] }),
      )
      .catch(() => {
        reported.current = 0;
      });
  }, [client, id, lastSeq, state]);

  const deliver = useCallback(
    async (item: Pending) => {
      setPending((list) =>
        list.map((entry) =>
          entry.clientMessageId === item.clientMessageId
            ? { ...entry, failed: false }
            : entry,
        ),
      );
      try {
        const sent = await messagingClient.send(id, item.input);
        setMessages((list) => mergeMessages(list, [sent]));
        setPending((list) =>
          list.filter(
            (entry) => entry.clientMessageId !== item.clientMessageId,
          ),
        );
        void client.invalidateQueries({ queryKey: conversationKey(id) });
        return true;
      } catch (cause) {
        setPending((list) =>
          list.map((entry) =>
            entry.clientMessageId === item.clientMessageId
              ? { ...entry, failed: true }
              : entry,
          ),
        );
        return cause;
      }
    },
    [client, id],
  );

  /** Giữ nguyên `clientMessageId` khi gửi lại để server không tạo tin trùng. */
  function send(input: SendInput, preview?: string) {
    const item = {
      clientMessageId: input.clientMessageId,
      input,
      preview,
      failed: false,
    };
    setPending((list) => [...list, item]);
    return deliver(item);
  }

  async function recall(message: ChatMessage) {
    const result = await messagingClient.recall(id, message.id);
    setMessages((list) => mergeMessages(list, [result]));
  }

  function patchConversation(change: Partial<Conversation>) {
    client.setQueryData<Conversation>(conversationKey(id), (data) =>
      data ? { ...data, ...change } : data,
    );
    void client.invalidateQueries({ queryKey: ['messaging', 'conversations'] });
  }

  return {
    self,
    conversation,
    messages,
    loaded,
    reload: loadLatest,
    hasOlder: older !== null,
    loadingOlder,
    loadOlder,
    pending,
    send,
    retry: deliver,
    discard: (clientMessageId: string) =>
      setPending((list) =>
        list.filter((entry) => entry.clientMessageId !== clientMessageId),
      ),
    recall,
    receipts,
    patchConversation,
  };
}
