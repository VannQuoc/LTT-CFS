import { describe, expect, it } from 'vitest';
import type { StoryRing } from '../../../shared/api/story-client';
import { timeLeft } from '../../../shared/lib/time';
import { nextAuthor, personName, previousAuthor, startIndex } from '../model';

const ring = (authorId: string, unseen: boolean): StoryRing => ({
  authorId,
  latestAt: '2026-12-14T00:00:00.000Z',
  unseen,
});

describe('story model', () => {
  const rings = [ring('a', true), ring('b', false), ring('c', true)];

  it('đi tiếp tới người còn story chưa xem, bỏ qua người đã xem hết', () => {
    expect(nextAuthor(rings, 'a')).toBe('c');
    expect(nextAuthor(rings, 'c')).toBeNull();
  });

  it('tác giả không có trong dải thì bắt đầu tìm từ đầu dải', () => {
    expect(nextAuthor(rings, 'x')).toBe('a');
  });

  it('quay lại người đứng trước, người đầu thì không có', () => {
    expect(previousAuthor(rings, 'b')).toBe('a');
    expect(previousAuthor(rings, 'a')).toBeNull();
  });

  it('mở ở story đầu tiên chưa xem, xem hết thì từ đầu', () => {
    expect(startIndex([{ seen: true }, { seen: false }])).toBe(1);
    expect(startIndex([{ seen: true }, { seen: true }])).toBe(0);
  });

  it('thiếu hồ sơ tác giả thì hiện tên chung', () => {
    expect(personName(undefined)).toBe('Người dùng LTT CFS');
  });

  it('thời gian còn lại làm tròn xuống', () => {
    const now = Date.parse('2026-12-14T00:00:00.000Z');
    expect(timeLeft('2026-12-14T00:00:30.000Z', now)).toBe('sắp hết hạn');
    expect(timeLeft('2026-12-14T00:45:00.000Z', now)).toBe('còn 45 phút');
    expect(timeLeft('2026-12-14T05:59:00.000Z', now)).toBe('còn 5 giờ');
    expect(timeLeft('2026-12-16T01:00:00.000Z', now)).toBe('còn 2 ngày');
  });
});
