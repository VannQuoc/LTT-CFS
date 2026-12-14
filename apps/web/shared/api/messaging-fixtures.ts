import { assetStatus, seedAsset } from './campus-fixtures';

// Nhắn tin trong chế độ dữ liệu thử (docs/api/messaging.md, T20b). Giữ trong bộ
// nhớ của tab; tải lại trang thì về trạng thái đầu.

type State = 'active' | 'incoming' | 'outgoing' | 'left' | 'rejected';
type Message = {
  id: string;
  conversationId: string;
  seq: number;
  senderId: string | null;
  kind: 'text' | 'image' | 'recalled';
  text: string | null;
  mediaId: string | null;
  createdAt: string;
  clientMessageId?: string;
  viewOnce?: true;
  viewOnceState?: 'unopened' | 'opened' | 'expired';
};
export type FixturePerson = {
  accountId: string;
  handle: string;
  displayName: string;
  avatarMediaId: string | null;
};
type Conversation = {
  id: string;
  type: 'direct' | 'group';
  title: string | null;
  peerId: string | null;
  peer?: FixturePerson;
  participants?: Record<string, FixturePerson>;
  state: State;
  archived: boolean;
  mutedUntil: string | null;
  seen: number;
  messages: Message[];
  /** Mỗi người khác đã xem tới đâu (người gửi đọc qua GET receipts). */
  others: string[];
};

const store = new Map<string, Conversation[]>();
let counter = 0;
const id = (prefix: number) =>
  '01948800-0000-7000-8000-' +
  String(prefix * 10_000 + ++counter).padStart(12, '0');
const ago = (minutes: number) =>
  new Date(Date.now() - minutes * 60_000).toISOString();

function thread(
  viewer: string,
  peer: string,
  lines: [mine: boolean, text: string, minutes: number][],
) {
  return lines.map(([mine, text, minutes], index) => ({
    id: id(7),
    conversationId: '',
    seq: index + 1,
    senderId: mine ? viewer : peer,
    kind: 'text' as const,
    text,
    mediaId: null,
    createdAt: ago(minutes),
  }));
}

const person = (accountId: string, handle: string, displayName: string) => ({
  accountId,
  handle,
  displayName,
  avatarMediaId: null,
});
export const strangers = {
  'demo-friend': person(
    '01948800-0000-7000-8000-00000000b003',
    'thu.ha',
    'Thu Hà',
  ),
  'demo-stranger': person(
    '01948800-0000-7000-8000-00000000b004',
    'bao.ngoc',
    'Bảo Ngọc',
  ),
  'demo-old': person(
    '01948800-0000-7000-8000-00000000b005',
    'hoang.nam',
    'Hoàng Nam',
  ),
};

function seed(
  viewer: string,
  lookup: (userId: string) => FixturePerson | null,
): Conversation[] {
  const other = viewer === 'demo-admin' ? 'demo-reader' : 'demo-admin';
  const otherPerson = lookup(other)!;
  const make = (
    fields: Omit<Conversation, 'id' | 'messages' | 'seen'> & {
      messages: Message[];
      seen?: number;
    },
  ): Conversation => {
    const conversationId = id(6);
    const messages = fields.messages.map((item) => ({
      ...item,
      conversationId,
    }));
    return {
      ...fields,
      id: conversationId,
      messages,
      seen: fields.seen ?? messages.length,
    };
  };
  return [
    make({
      type: 'direct',
      title: null,
      peerId: other,
      peer: otherPerson,
      state: 'active',
      archived: false,
      mutedUntil: null,
      others: [other],
      seen: 3,
      messages: [
        ...thread(viewer, other, [
          [false, 'Ê mai ôn Toán ở thư viện không?', 50],
          [true, 'Có nè, sau tiết 5 nha', 48],
          [false, 'Ok, nhớ mang đề thử hôm trước', 47],
          [false, 'Mình mua trà tắc cho cả nhóm luôn 😆', 5],
          [false, 'Bạn uống ít đá hay nhiều đá?', 4],
        ]),
        {
          id: id(7),
          conversationId: '',
          seq: 6,
          senderId: other,
          kind: 'image',
          text: null,
          mediaId: seedAsset(28),
          createdAt: ago(3),
          viewOnce: true,
          viewOnceState: 'unopened',
        },
      ],
    }),
    make({
      type: 'group',
      title: 'Nhóm ôn Toán 11A3',
      peerId: null,
      participants: {
        [viewer]: lookup(viewer)!,
        [other]: otherPerson,
        'demo-friend': strangers['demo-friend'],
      },
      state: 'active',
      archived: false,
      mutedUntil: null,
      others: [other, 'demo-friend'],
      messages: thread(viewer, 'demo-friend', [
        [false, 'Mọi người làm xong câu 4 chưa?', 300],
        [true, 'Mình ra đáp án 12, ai check giúp', 290],
        [false, 'Đúng rồi đó', 280],
      ]),
    }),
    make({
      type: 'direct',
      title: null,
      peerId: 'demo-stranger',
      peer: strangers['demo-stranger'],
      state: 'incoming',
      archived: false,
      mutedUntil: null,
      others: ['demo-stranger'],
      seen: 0,
      messages: thread(viewer, 'demo-stranger', [
        [
          false,
          'Chào bạn, mình ở CLB Sách, cho mình hỏi lịch họp tuần này với',
          120,
        ],
      ]),
    }),
    make({
      type: 'direct',
      title: null,
      peerId: 'demo-old',
      peer: strangers['demo-old'],
      state: 'active',
      archived: true,
      mutedUntil: null,
      others: ['demo-old'],
      messages: thread(viewer, 'demo-old', [
        [false, 'Cảm ơn bạn nhiều nha', 60 * 24 * 9],
      ]),
    }),
  ];
}

function view(conversation: Conversation) {
  const { messages, ...rest } = conversation;
  const item = { ...rest, others: undefined };
  const lastSeq = messages.at(-1)?.seq ?? 0;
  return {
    ...item,
    updatedAt: messages.at(-1)?.createdAt ?? ago(0),
    lastSeq,
    delivered: lastSeq,
    unread: Math.max(0, lastSeq - item.seen),
  };
}

// Ảnh xem một lần không bao giờ lộ mã ảnh trong danh sách tin.
const publicMessage = (message: Message) => ({
  ...message,
  mediaId: message.viewOnce ? null : message.mediaId,
  clientMessageId: undefined,
});
const failure = (status: number, code: string) =>
  Response.json({ code }, { status });

type People = {
  byUser: (userId: string) => FixturePerson | null;
  byAccount: (accountId: string) => { userId: string } | null;
};

/** Trả lời hoặc thả cảm xúc story thành tin nhắn trực tiếp (stories.md). */
export function fixtureStoryMessage(
  viewer: string,
  peer: string,
  people: People,
  text: string,
) {
  if (!store.has(viewer)) store.set(viewer, seed(viewer, people.byUser));
  const list = store.get(viewer)!;
  let conversation = list.find(
    (item) => item.type === 'direct' && item.peerId === peer,
  );
  if (!conversation) {
    conversation = {
      id: id(6),
      type: 'direct',
      title: null,
      peerId: peer,
      peer: people.byUser(peer) ?? undefined,
      state: 'active',
      archived: false,
      mutedUntil: null,
      seen: 0,
      messages: [],
      others: [peer],
    };
    list.push(conversation);
  }
  const message: Message = {
    id: id(8),
    conversationId: conversation.id,
    seq: (conversation.messages.at(-1)?.seq ?? 0) + 1,
    senderId: viewer,
    kind: 'text',
    text,
    mediaId: null,
    createdAt: new Date().toISOString(),
  };
  conversation.messages.push(message);
  conversation.seen = message.seq;
  return { conversationId: conversation.id, messageId: message.id };
}

export function fakeMessaging(
  path: string,
  method: string,
  query: URLSearchParams,
  body: Record<string, unknown>,
  viewer: string,
  people: People,
): Response | null {
  const prefix = '/api/v1/messaging/conversations';
  if (!path.startsWith(prefix)) return null;
  if (!store.has(viewer)) store.set(viewer, seed(viewer, people.byUser));
  const list = store.get(viewer)!;
  const rest = path.slice(prefix.length).split('/').filter(Boolean);

  if (rest.length === 0 && method === 'GET') {
    const archived = query.get('archived') === 'true';
    const items = list
      .filter((item) => item.archived === archived && item.state !== 'rejected')
      .map(view)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return Response.json({ items, nextCursor: null });
  }
  if (rest.length === 0 && method === 'POST') {
    const target =
      body.type === 'direct' && typeof body.accountId === 'string'
        ? people.byAccount(body.accountId)
        : null;
    if (!target || target.userId === viewer)
      return failure(403, 'p1.forbidden');
    const existing = list.find(
      (item) => item.type === 'direct' && item.peerId === target.userId,
    );
    if (existing) return Response.json(view(existing));
    const created: Conversation = {
      id: id(6),
      type: 'direct',
      title: null,
      peerId: target.userId,
      peer: people.byUser(target.userId)!,
      state: 'outgoing',
      archived: false,
      mutedUntil: null,
      seen: 0,
      messages: [],
      others: [target.userId],
    };
    list.push(created);
    return Response.json(view(created));
  }
  const conversation = list.find((item) => item.id === rest[0]);
  if (!conversation) return failure(404, 'p1.not_found');
  const action = rest.slice(1).join('/');
  if (action === '' && method === 'GET')
    return Response.json(view(conversation));

  if (action === '' && method === 'PATCH') {
    if (typeof body.archived === 'boolean')
      conversation.archived = body.archived;
    if (body.mutedUntil !== undefined)
      conversation.mutedUntil = body.mutedUntil as string | null;
    return Response.json({});
  }
  if (action === 'request' && method === 'POST') {
    conversation.state = body.accept ? 'active' : 'rejected';
    return Response.json({});
  }
  if (action === 'leave' && method === 'POST') {
    conversation.state = 'left';
    return Response.json({});
  }
  if (action === 'receipts' && method === 'POST') {
    if (typeof body.seen === 'number')
      conversation.seen = Math.max(conversation.seen, body.seen);
    return Response.json({});
  }
  if (action === 'receipts' && method === 'GET') {
    // Người kia "xem" tin sau 4 giây để thấy dấu đã xem đổi khi hỏi lại.
    const cutoff = Date.now() - 4_000;
    const seen = Math.max(
      0,
      ...conversation.messages
        .filter((item) => Date.parse(item.createdAt) <= cutoff)
        .map((item) => item.seq),
    );
    return Response.json({
      items: conversation.others.map((userId) => ({
        userId,
        seen,
        delivered: conversation.messages.at(-1)?.seq ?? 0,
      })),
    });
  }
  if (action === 'messages' && method === 'GET') {
    const before = Number(query.get('before') ?? 0);
    const after = query.get('after');
    const size = 20;
    if (after !== null) {
      const items = conversation.messages
        .filter((item) => item.seq > Number(after))
        .slice(0, size);
      return Response.json({
        items: items.map(publicMessage),
        nextSeq: items.length === size ? items.at(-1)!.seq : null,
      });
    }
    const items = conversation.messages
      .filter((item) => !before || item.seq < before)
      .reverse()
      .slice(0, size);
    return Response.json({
      items: items.map(publicMessage),
      nextSeq:
        items.length === size && items.at(-1)!.seq > 1
          ? items.at(-1)!.seq
          : null,
    });
  }
  if (action === 'messages' && method === 'POST') {
    if (conversation.state === 'left' || conversation.state === 'incoming')
      return failure(403, 'p1.forbidden');
    const existing = conversation.messages.find(
      (item) =>
        item.senderId === viewer &&
        item.clientMessageId === body.clientMessageId,
    );
    if (existing) return Response.json(publicMessage(existing));
    const text = typeof body.text === 'string' ? body.text.trim() : null;
    const message: Message = {
      id: id(8),
      conversationId: conversation.id,
      seq: (conversation.messages.at(-1)?.seq ?? 0) + 1,
      senderId: viewer,
      kind: body.kind === 'image' ? 'image' : 'text',
      text: body.kind === 'image' ? null : text,
      mediaId: body.kind === 'image' ? String(body.mediaId) : null,
      createdAt: new Date().toISOString(),
      clientMessageId: String(body.clientMessageId),
      ...(body.kind === 'image' && body.viewOnce === true
        ? { viewOnce: true as const, viewOnceState: 'unopened' as const }
        : {}),
    };
    conversation.messages.push(message);
    conversation.seen = message.seq;
    return Response.json(publicMessage(message));
  }
  const recall = /^messages\/([^/]+)\/recall$/u.exec(action);
  if (recall && method === 'POST') {
    const message = conversation.messages.find((item) => item.id === recall[1]);
    if (!message || message.senderId !== viewer)
      return failure(403, 'p1.forbidden');
    if (Date.now() - Date.parse(message.createdAt) > 15 * 60_000)
      return failure(409, 'p1.conflict');
    Object.assign(message, { kind: 'recalled', text: null, mediaId: null });
    return Response.json(publicMessage(message));
  }
  const once = /^messages\/([^/]+)\/open-once$/u.exec(action);
  if (once && method === 'POST') {
    const message = conversation.messages.find((item) => item.id === once[1]);
    if (
      !message?.viewOnce ||
      message.senderId === viewer ||
      message.viewOnceState !== 'unopened' ||
      conversation.type !== 'direct'
    )
      return failure(404, 'p1.not_found');
    message.viewOnceState = 'opened';
    const url = assetStatus(message.mediaId!)?.variants[0]?.url;
    return url ? Response.json({ url }) : failure(404, 'p1.not_found');
  }
  const image = /^messages\/([^/]+)\/image$/u.exec(action);
  if (image && method === 'GET') {
    const message = conversation.messages.find((item) => item.id === image[1]);
    if (message?.viewOnce) return failure(404, 'p1.not_found');
    const url = message?.mediaId
      ? assetStatus(message.mediaId)?.variants[0]?.url
      : undefined;
    return url ? Response.json({ url }) : failure(404, 'p1.not_found');
  }
  return failure(404, 'p1.not_found');
}
