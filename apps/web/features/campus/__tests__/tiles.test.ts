import { describe, expect, it } from 'vitest';
import { boundsAround, estimateTiles } from '../map/tiles';

describe('ước lượng nền bản đồ', () => {
  it('khung quanh điểm có cạnh đúng bán kính', () => {
    const box = boundsAround(10.0341, 105.7835, 3);
    // 3 km theo vĩ độ ≈ 0.02698 độ.
    expect(box.north - 10.0341).toBeCloseTo(0.02698, 4);
    expect(box.east - 105.7835).toBeGreaterThan(box.north - 10.0341);
  });

  it('đếm ô từ zoom 0 và tăng theo mức chi tiết', () => {
    const box = boundsAround(10.0341, 105.7835, 3);
    expect(estimateTiles(box, 0)).toBe(1);
    const z14 = estimateTiles(box, 14);
    const z15 = estimateTiles(box, 15);
    expect(z15).toBeGreaterThan(z14);
    // Bán kính 3 km ở zoom 15 chỉ vài trăm ô, dưới giới hạn mặc định 20 000.
    expect(z15).toBeLessThan(1000);
  });
});
