import { z } from 'zod';
import { createGatewayRequest, json, segment } from './p1-client';

// Schema phía client cho docs/api/messaging.md (hợp đồng gốc: packages/contracts
// messaging-wire.ts). Không strict để backend thêm trường (ví dụ thông tin
// người chat) mà web cũ không hỏng.
const time = z.iso.datetime({ offset: true });
const seq = z.int().nonnegative();
// Người trong hội thoại (T20b). Server chỉ gửi người xem được phép nhận diện.
const person = z.object({
  accountId: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarMediaId: z.string().nullable().catch(null),
});
const conversation = z.object({
  id: z.string(),
  type: z.enum(['direct', 'group']),
  title: z.string().nullable(),
  peerId: z.string().nullable(),
  updatedAt: time,
  lastSeq: seq,
  delivered: seq,
  seen: seq,
  unread: seq,
  archived: z.boolean(),
  mutedUntil: time.nullable(),
  state: z.enum(['active', 'incoming', 'outgoing', 'left', 'rejected']),
  peer: person.optional().catch(undefined),
  members: z.array(person).optional().catch(undefined),
  /** Map userId (như `senderId`) sang hồ sơ, để hiện tên người gửi. */
  participants: z.record(z.string(), person).optional().catch(undefined),
});
const message = z.object({
  id: z.string(),
  conversationId: z.string(),
  seq: z.int().positive(),
  senderId: z.string().nullable(),
  kind: z.enum(['text', 'image', 'recalled']).catch('recalled'),
  text: z.string().nullable(),
  mediaId: z.string().nullable(),
  createdAt: time,
  /** Ảnh xem một lần (T30): server luôn trả `mediaId: null` cho loại này. */
  viewOnce: z.literal(true).nullish().catch(undefined),
  /** Đề xuất bổ sung cho T30; thiếu thì web chỉ biết khi bấm mở. */
  viewOnceState: z
    .enum(['unopened', 'opened', 'expired'])
    .optional()
    .catch(undefined),
});
const conversationPage = z.object({
  items: z.array(conversation),
  nextCursor: z.string().nullable(),
});
const messagePage = z.object({
  items: z.array(message),
  nextSeq: seq.nullable(),
});
const receipts = z.object({
  items: z.array(z.object({ userId: z.string(), seen: seq, delivered: seq })),
});
const empty = z.object({});

export type Conversation = z.output<typeof conversation>;
export type Participant = z.output<typeof person>;
export type ChatMessage = z.output<typeof message>;
export type ConversationState = Conversation['state'];
export type SendInput =
  | { kind: 'text'; clientMessageId: string; text: string }
  | {
      kind: 'image';
      clientMessageId: string;
      mediaId: string;
      viewOnce?: true;
    };

export function createMessagingClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  const base = '/v1/messaging/conversations';
  const one = (id: string) => base + '/' + segment(id);
  return {
    conversations: (
      filters: { archived: boolean; cursor?: string },
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(base, {
          archived: String(filters.archived),
          cursor: filters.cursor,
        }),
        conversationPage,
        { signal },
      ),
    conversation: (id: string, signal?: AbortSignal) =>
      read(one(id), conversation, { signal }),
    /** Mở chat 1-1 từ hồ sơ; server trả lại đoạn chat cũ nếu đã có. */
    startDirect: (accountId: string) =>
      read(base, conversation, json({ type: 'direct', accountId })),
    startGroup: (title: string, accountIds: string[]) =>
      read(base, conversation, json({ type: 'group', title, accountIds })),
    /** Tin cũ hơn `before` (giảm dần) hoặc mới hơn `after` (tăng dần). */
    messages: (
      id: string,
      cursor: { before?: number; after?: number },
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(one(id) + '/messages', {
          before: cursor.before?.toString(),
          after: cursor.after?.toString(),
        }),
        messagePage,
        { signal },
      ),
    send: (id: string, input: SendInput) =>
      read(one(id) + '/messages', message, json(input)),
    recall: (id: string, messageId: string) =>
      read(one(id) + '/messages/' + segment(messageId) + '/recall', message, {
        method: 'POST',
      }),
    image: (id: string, messageId: string, signal?: AbortSignal) =>
      read(
        one(id) + '/messages/' + segment(messageId) + '/image',
        z.object({ url: z.string() }),
        { signal },
      ),
    /** Mở ảnh xem một lần: lần đầu khoá theo phiên; đã mở hoặc hết hạn thì 404. */
    openOnce: (id: string, messageId: string) =>
      read(
        one(id) + '/messages/' + segment(messageId) + '/open-once',
        z.object({ url: z.string() }),
        json({}),
      ),
    markReceipt: (id: string, receipt: { delivered?: number; seen?: number }) =>
      read(one(id) + '/receipts', empty, json(receipt)),
    receipts: (id: string, signal?: AbortSignal) =>
      read(one(id) + '/receipts', receipts, { signal }),
    update: (
      id: string,
      change: { archived?: boolean; mutedUntil?: string | null },
    ) => read(one(id), empty, json(change, 'PATCH')),
    decide: (id: string, accept: boolean) =>
      read(one(id) + '/request', empty, json({ accept })),
    leave: (id: string) => read(one(id) + '/leave', empty, { method: 'POST' }),
  };
}

export type MessagingClient = ReturnType<typeof createMessagingClient>;
