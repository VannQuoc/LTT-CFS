import { describe, expect, it } from 'vitest';
import { fitWithin } from '../image';

describe('fitWithin', () => {
  it('thu ảnh lớn về cạnh dài tối đa, giữ tỉ lệ', () => {
    expect(fitWithin(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(1000, 5000, 2048)).toEqual({ width: 410, height: 2048 });
  });

  it('không phóng to ảnh nhỏ', () => {
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});
