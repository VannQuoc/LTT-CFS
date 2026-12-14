import type { ChatMessage, Conversation } from '@/shared/api/messaging-client';

/**
 * Nhịp phía client: hỏi tin mới khi realtime mất kết nối (hoặc dữ liệu thử) và
 * khoảng tối thiểu giữa hai frame `typing`. Server vẫn tự giới hạn theo
 * `realtime.typing.intervalSeconds`; đây không phải tham số vận hành.
 */
export const pollMs = { thread: 4_000, inbox: 20_000, typing: 3_000 } as const;

export const unknownPeer = 'Người dùng LTT CFS';

/** Tên hiển thị của hội thoại: tên nhóm, hoặc tên người chat (T20b). */
export function conversationName(conversation: Conversation) {
  if (conversation.type === 'group')
    return conversation.title?.trim() || 'Nhóm chưa đặt tên';
  return conversation.peer?.displayName || unknownPeer;
}

export function isMuted(conversation: Conversation, now = Date.now()) {
  return (
    conversation.mutedUntil !== null &&
    Date.parse(conversation.mutedUntil) > now
  );
}

/** Tên người gửi trong nhóm, theo `participants` (map userId sang hồ sơ). */
export function senderName(
  conversation: Conversation,
  senderId: string | null,
) {
  if (!senderId) return 'Thành viên nhóm';
  return (
    conversation.participants?.[senderId]?.displayName ?? 'Thành viên nhóm'
  );
}

/** Gộp tin theo `seq`, bản mới thắng (thu hồi đè lên bản cũ), sắp tăng dần. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const bySeq = new Map(current.map((item) => [item.seq, item]));
  for (const item of incoming) bySeq.set(item.seq, item);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/** Dòng phụ trong hộp thư; DTO không có nội dung tin cuối nên chỉ báo trạng thái. */
export function conversationStatus(conversation: Conversation) {
  if (conversation.state === 'incoming') return 'Muốn nhắn tin với bạn';
  if (conversation.state === 'outgoing') return 'Đang chờ người nhận đồng ý';
  if (conversation.state === 'left') return 'Bạn đã rời nhóm';
  if (conversation.unread > 0)
    return conversation.unread === 1
      ? '1 tin nhắn mới'
      : `${conversation.unread} tin nhắn mới`;
  if (conversation.lastSeq === 0) return 'Chưa có tin nhắn';
  return 'Đã xem hết';
}

/** Trạng thái tin cuối của mình: số người đã xem (nhóm) hoặc đã xem (1-1). */
export function receiptText(
  seq: number,
  receipts: { userId: string; seen: number }[],
  self: string | undefined,
  type: Conversation['type'],
) {
  const seen = receipts.filter(
    (item) => item.userId !== self && item.seen >= seq,
  ).length;
  if (!seen) return 'Đã gửi';
  return type === 'group' ? `${seen} người đã xem` : 'Đã xem';
}

const dayFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
});

export function dayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const start = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days === 0) return 'Hôm nay';
  if (days === 1) return 'Hôm qua';
  return dayFormat.format(date);
}

export const clockTime = (iso: string) => timeFormat.format(new Date(iso));
