import { describe, expect, it, vi } from 'vitest';
import type { ReactionSummary } from '@/shared/api/p1-client';
import {
  applyReaction,
  createReactionLoader,
  emptySummary,
} from '../reaction-model';

const base: ReactionSummary = {
  target: 'post',
  id: 'p1',
  counts: { like: 2, haha: 1 },
  total: 3,
  mine: 'haha',
};

describe('Cập nhật cảm xúc lạc quan', () => {
  it('đổi loại thì chuyển một lượt sang loại mới', () => {
    expect(applyReaction(base, 'like')).toMatchObject({
      counts: { like: 3 },
      total: 3,
      mine: 'like',
    });
  });

  it('bỏ cảm xúc thì xoá loại về 0 khỏi bảng đếm', () => {
    expect(applyReaction(base, null)).toEqual({
      ...base,
      counts: { like: 2 },
      total: 2,
      mine: null,
    });
  });
});

describe('Gom yêu cầu cảm xúc', () => {
  it('gộp các bài trong cùng nhịp thành lô theo giới hạn', async () => {
    const load = vi.fn(async (ids: string[]) =>
      ids
        .filter((id) => id !== 'gone')
        .map((id) => ({ ...emptySummary(id), total: 1 })),
    );
    const get = createReactionLoader(load, 2);
    const results = await Promise.all(['a', 'b', 'gone', 'a'].map(get));
    expect(load.mock.calls).toEqual([[['a', 'b']], [['gone']]]);
    expect(results.map((item) => item.total)).toEqual([1, 1, 0, 1]);
  });

  it('báo lỗi cho mọi bài trong lô khi tải hỏng', async () => {
    const get = createReactionLoader(async () => {
      throw new Error('mạng');
    });
    await expect(get('x')).rejects.toThrow('mạng');
  });
});
