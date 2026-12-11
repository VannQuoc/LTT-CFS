import { describe, expect, it } from 'vitest';
import type { PostItem } from '@/shared/api/p1-client';
import { noteColors } from '../note-colors';

const confession = (id: string, confessionNumber?: number): PostItem => ({
  id,
  body: 'x',
  createdAt: '2026-12-11T00:00:00Z',
  mine: false,
  anonymous: true,
  author: null,
  confessionNumber,
});

describe('Màu giấy note', () => {
  it('hai confession liền nhau không trùng màu', () => {
    const colors = noteColors([
      confession('a', 6),
      confession('b', 12),
      confession('c', 18),
    ]);
    expect([...colors.values()]).toEqual([0, 1, 0]);
  });

  it('bài có tên không nhận màu và không làm gãy chuỗi so sánh', () => {
    const named: PostItem = {
      ...confession('n'),
      anonymous: false,
      author: { id: 'u', displayName: 'An' },
    };
    const colors = noteColors([confession('a', 1), named, confession('b', 7)]);
    expect(colors.has('n')).toBe(false);
    expect(colors.get('a')).not.toBe(colors.get('b'));
  });
});
