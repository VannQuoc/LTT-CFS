import { describe, expect, it } from 'vitest';
import {
  conversationName,
  conversationStatus,
  mergeMessages,
  receiptText,
  unknownPeer,
} from '../model';

const base = {
  id: 'c1',
  type: 'direct' as const,
  title: null,
  peerId: 'u2',
  updatedAt: '2026-12-13T10:00:00Z',
  lastSeq: 5,
  delivered: 5,
  seen: 5,
  unread: 0,
  archived: false,
  mutedUntil: null,
  state: 'active' as const,
};
const message = (seq: number, kind: 'text' | 'recalled' = 'text') => ({
  id: 'm' + seq,
  conversationId: 'c1',
  seq,
  senderId: 'u1',
  kind,
  text: kind === 'text' ? 'x' : null,
  mediaId: null,
  createdAt: '2026-12-13T10:00:00Z',
});

describe('messages model', () => {
  it('không có tên người chat thì dùng nhãn chung, không hiện mã', () => {
    expect(conversationName(base)).toBe(unknownPeer);
    expect(
      conversationName({
        ...base,
        peer: {
          accountId: 'a2',
          handle: 'lan',
          displayName: 'Lan',
          avatarMediaId: null,
        },
      }),
    ).toBe('Lan');
    expect(conversationName({ ...base, type: 'group', title: '  ' })).toBe(
      'Nhóm chưa đặt tên',
    );
  });

  it('gộp tin theo seq, bản thu hồi đè bản cũ', () => {
    const merged = mergeMessages(
      [message(1), message(2)],
      [message(2, 'recalled'), message(3)],
    );
    expect(merged.map((item) => item.seq)).toEqual([1, 2, 3]);
    expect(merged[1]!.kind).toBe('recalled');
  });

  it('trạng thái hộp thư theo yêu cầu và số chưa đọc', () => {
    expect(conversationStatus({ ...base, state: 'incoming' })).toBe(
      'Muốn nhắn tin với bạn',
    );
    expect(conversationStatus({ ...base, unread: 3 })).toBe('3 tin nhắn mới');
  });

  it('đếm người đã xem, bỏ chính mình', () => {
    const receipts = [
      { userId: 'u1', seen: 9 },
      { userId: 'u2', seen: 4 },
      { userId: 'u3', seen: 5 },
    ];
    expect(receiptText(5, receipts, 'u1', 'group')).toBe('1 người đã xem');
    expect(receiptText(6, receipts, 'u1', 'direct')).toBe('Đã gửi');
  });
});
