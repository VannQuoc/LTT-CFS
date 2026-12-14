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
import { useRealtime, useRealtimeStatus } from '@/features/realtime';
import { mergeMessages, pollMs } from './model';

export type Pending = {
  clientMessageId: string;
  input: SendInput;
  preview?: string;
  failed: boolean;
};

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
    queryFn: ({ signal }) => messagingClient.conversation(id, signal),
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
  const realtime = useRealtime();
  const live = useRealtimeStatus() === 'live';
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

  // Lấy tin mới hơn `seq` cuối (nhiều trang) và số đã xem của người khác.
  const lastRef = useRef(0);
  lastRef.current = lastSeq;
  const catchUp = useCallback(async () => {
    let after = lastRef.current;
    for (let page = 0; page < 10; page += 1) {
      const result = await messagingClient.messages(id, { after });
      if (result.items.length === 0) break;
      setMessages((list) => mergeMessages(list, result.items));
      if (result.nextSeq === null) break;
      after = result.nextSeq;
    }
    const read = await messagingClient.receipts(id);
    setReceipts(read.items);
  }, [id]);

  // Có realtime thì nghe sự kiện của đoạn chat này; mất kết nối thì hỏi định kỳ
  // khi tab đang hiện (D-060).
  useEffect(() => {
    if (loaded !== 'ready') return;
    let stopped = false;
    const tick = () => {
      if (!stopped && visible()) catchUp().catch(() => undefined);
    };
    tick();
    if (live && realtime) {
      const offUpdate = realtime.on('update', (update) => {
        if (update.conversationId !== id) return;
        if (update.type === 'msg.new') tick();
        if (update.type === 'msg.recalled' && update.seq)
          void messagingClient
            .messages(id, { before: update.seq + 1 })
            .then((page) =>
              setMessages((list) =>
                mergeMessages(
                  list,
                  page.items.filter((item) => item.seq === update.seq),
                ),
              ),
            )
            .catch(() => undefined);
        if (update.type === 'receipt' && update.userId) {
          const { userId, delivered = 0, seen = 0 } = update;
          setReceipts((list) => {
            const others = list.filter((item) => item.userId !== userId);
            const current = list.find((item) => item.userId === userId);
            return [
              ...others,
              {
                userId,
                delivered: Math.max(delivered, current?.delivered ?? 0),
                seen: Math.max(seen, current?.seen ?? 0),
              },
            ];
          });
        }
      });
      const offResync = realtime.on('resync', tick);
      return () => {
        stopped = true;
        offUpdate();
        offResync();
      };
    }
    const timer = setInterval(tick, pollMs.thread);
    document.addEventListener('visibilitychange', tick);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [catchUp, id, live, loaded, realtime]);

  // Đang gõ: chỉ biết có người gõ, frame không mang danh tính.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!realtime) return;
    realtime.watch(id);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = realtime.on('typing', (event) => {
      if (event.conversationId !== id) return;
      clearTimeout(timer);
      setTyping(event.active);
      if (event.active && event.ttlMs > 0)
        timer = setTimeout(() => setTyping(false), event.ttlMs);
    });
    return () => {
      off();
      clearTimeout(timer);
      realtime.watch(null);
    };
  }, [id, realtime]);
  useEffect(() => {
    if (lastSeq) setTyping(false);
  }, [lastSeq]);

  // Đang hoạt động của người chat 1-1 (server lọc theo quyền riêng tư).
  const peerId =
    conversation.data?.type === 'direct' ? conversation.data.peerId : null;
  const [online, setOnline] = useState<boolean>();
  useEffect(() => {
    if (!realtime || !peerId) return;
    realtime.subscribePresence([peerId]);
    const off = realtime.on('presence', (items) => {
      const item = items.find((entry) => entry.userId === peerId);
      if (item) setOnline(item.online);
    });
    return () => {
      off();
      realtime.subscribePresence([]);
    };
  }, [peerId, realtime]);

  const typedAt = useRef(0);
  /** Báo đang gõ, tối đa một lần mỗi nhịp; server còn tự giới hạn. */
  function notifyTyping(active: boolean) {
    if (!realtime || !live) return;
    const now = Date.now();
    if (active && now - typedAt.current < pollMs.typing) return;
    typedAt.current = active ? now : 0;
    realtime.typing(id, active);
  }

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
    typing,
    online,
    notifyTyping,
  };
}
