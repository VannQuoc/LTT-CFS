import { describe, expect, it } from 'vitest';
import { prioritizeReport } from '../src/modules/cases/domain/priority.js';

describe('Ưu tiên hồ sơ', () => {
  const limits = { reports: 5, reach: 100 };

  it('xếp trường hợp khẩn lên đầu kể cả khi chỉ có một người báo cáo', () => {
    expect(prioritizeReport('self_harm', 1, 0, limits)).toBe('urgent');
    expect(prioritizeReport('immediate_danger', 1, 0, limits)).toBe('urgent');
  });

  it('dùng cả loại vi phạm, số người báo và độ lan truyền', () => {
    expect(prioritizeReport('personal_information', 1, 0, limits)).toBe('high');
    expect(prioritizeReport('spam', 5, 0, limits)).toBe('high');
    expect(prioritizeReport('spam', 1, 100, limits)).toBe('high');
    expect(prioritizeReport('spam', 4, 99, limits)).toBe('normal');
  });
});
