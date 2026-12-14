import { describe, expect, it } from 'vitest';
import { backoff, judge } from '../sequence';

describe('realtime sequence', () => {
  it('áp dụng đúng pts kế tiếp, bỏ pts cũ, báo khoảng trống', () => {
    expect(judge(21, 22)).toBe('apply');
    expect(judge(21, 21)).toBe('duplicate');
    expect(judge(21, 5)).toBe('duplicate');
    expect(judge(21, 24)).toBe('gap');
    expect(judge(null, 1)).toBe('gap');
  });

  it('chờ kết nối lại tăng dần và có trần', () => {
    expect(backoff(0, 1)).toBe(1_000);
    expect(backoff(3, 1)).toBe(8_000);
    expect(backoff(20, 1)).toBe(30_000);
    expect(backoff(20, 0)).toBe(15_000);
  });
});
