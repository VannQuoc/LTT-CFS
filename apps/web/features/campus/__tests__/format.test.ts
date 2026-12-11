import { describe, expect, it } from 'vitest';
import {
  distanceLabel,
  distanceMeters,
  formatScore,
  openNow,
  parseCoordinates,
  priceRange,
} from '../format';

const at = (h: number, m = 0) => new Date(2026, 11, 11, h, m);

describe('campus format', () => {
  it('rút gọn khoảng giá', () => {
    expect(priceRange(15_000, 25_000)).toBe('15–25k');
    expect(priceRange(20_000, 20_000)).toBe('20k');
    expect(priceRange(12_500, 30_000)).toBe('12.5–30k');
    expect(priceRange(0, 0)).toBe('Miễn phí');
  });

  it('đọc giờ mở cửa dạng chữ tự do', () => {
    expect(openNow('6:00–9:30', at(7))).toBe(true);
    expect(openNow('6:00–9:30', at(9, 30))).toBe(false);
    expect(openNow('6h-9h, 15h-19h', at(16))).toBe(true);
    expect(openNow('18:00–2:00', at(1))).toBe(true);
    expect(openNow('Cả ngày', at(12))).toBeNull();
  });

  it('tính và ghi khoảng cách', () => {
    const d = distanceMeters({ lat: 10, lng: 105 }, { lat: 10.001, lng: 105 });
    expect(Math.round(d)).toBe(111);
    expect(distanceLabel(d)).toBe('110 m');
    expect(distanceLabel(1530)).toBe('1,5 km');
  });

  it('đọc toạ độ từ chữ hoặc link bản đồ', () => {
    expect(parseCoordinates('10.0341, 105.7835')).toEqual({
      lat: 10.0341,
      lng: 105.7835,
    });
    expect(
      parseCoordinates('https://www.google.com/maps/@10.0341,105.7835,17z'),
    ).toEqual({ lat: 10.0341, lng: 105.7835 });
    expect(parseCoordinates('quán gần cổng')).toBeNull();
    expect(parseCoordinates('95.1, 105.2')).toBeNull();
  });

  it('ghi điểm theo kiểu Việt Nam', () => {
    expect(formatScore(4.25)).toBe('4,3');
    expect(formatScore(null)).toBe('–');
  });
});
