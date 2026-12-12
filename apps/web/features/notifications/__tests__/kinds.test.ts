import { describe, expect, it } from 'vitest';
import { describeNotification } from '../kinds';

const item = (type: string, extra: object = {}) => ({
  id: 'n1',
  type,
  objectId: '01948800-0000-7000-8000-000000000001',
  outcome: null,
  count: 1,
  updatedAt: '2026-12-12T10:00:00Z',
  readAt: null,
  ...extra,
});

describe('describeNotification', () => {
  it('gộp nhiều lượt thì nói số lượng', () => {
    expect(describeNotification(item('comment', { count: 3 })).text).toBe(
      '3 bình luận mới ở bài của bạn.',
    );
  });

  it('chỉ trỏ tới bài khi đối tượng chắc chắn là bài', () => {
    expect(describeNotification(item('comment')).href).toBe(
      '/p/01948800-0000-7000-8000-000000000001',
    );
    expect(describeNotification(item('reaction')).href).toBeUndefined();
    expect(describeNotification(item('reply')).href).toBeUndefined();
  });

  it('kết quả kháng nghị theo outcome, outcome lạ dùng câu chung', () => {
    expect(
      describeNotification(item('appeal_decision', { outcome: 'overturn' }))
        .text,
    ).toContain('huỷ quyết định');
    expect(
      describeNotification(item('appeal_decision', { outcome: 'new' })).text,
    ).toBe('Kháng nghị của bạn đã có kết quả.');
  });

  it('loại chưa biết vẫn hiện, không dùng thuộc tính của Object', () => {
    expect(describeNotification(item('streak')).text).toBe(
      'Bạn có thông báo mới.',
    );
    expect(describeNotification(item('toString')).icon).toBe('bell');
  });
});
