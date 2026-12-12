import type { GeoPoint } from '@/shared/api/campus-client';

/** 15000–25000 thành "15–25k"; giá 0 là "Miễn phí". */
export function priceRange(min: number, max: number) {
  const k = (value: number) =>
    value % 1000 === 0 ? String(value / 1000) : (value / 1000).toFixed(1);
  if (max === 0) return 'Miễn phí';
  return min === max ? k(min) + 'k' : k(min) + '–' + k(max) + 'k';
}

/** Khoảng cách xấp xỉ (haversine), đủ cho vài km quanh trường. */
export function distanceMeters(a: GeoPoint, b: GeoPoint) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

export function distanceLabel(meters: number) {
  return meters < 1000
    ? Math.max(10, Math.round(meters / 10) * 10) + ' m'
    : (meters / 1000).toFixed(1).replace('.', ',') + ' km';
}

const range =
  /(\d{1,2})(?:[:h](\d{2})?)?\s*[–-]\s*(\d{1,2})(?:[:h](\d{2})?)?/gu;

/**
 * Giờ mở cửa là chữ tự do (ví dụ "6:00–9:30, 15:00–19:00"). Trả true/false khi đọc
 * được ít nhất một khoảng giờ, null khi không đọc được để giao diện không đoán.
 */
export function openNow(hours: string, now: Date) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  let found = false;
  for (const [, h1, m1, h2, m2] of hours.matchAll(range)) {
    const start = Number(h1) * 60 + Number(m1 ?? 0);
    const end = Number(h2) * 60 + Number(m2 ?? 0);
    if (start >= 24 * 60 || end > 24 * 60) continue;
    found = true;
    const inside =
      start <= end
        ? minutes >= start && minutes < end
        : minutes >= start || minutes < end;
    if (inside) return true;
  }
  return found ? false : null;
}

export function directionLinks({ lat, lng }: GeoPoint) {
  const at = lat.toFixed(6) + ',' + lng.toFixed(6);
  return {
    google: 'https://www.google.com/maps/dir/?api=1&destination=' + at,
    apple: 'https://maps.apple.com/?daddr=' + at,
  };
}

/**
 * Đọc toạ độ từ chữ người dùng dán vào: "10.03, 105.78" hoặc link Google Maps có
 * "@10.03,105.78" hay "?q=10.03,105.78". Trả null khi không hợp lệ.
 */
export function parseCoordinates(text: string): GeoPoint | null {
  const match = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/u.exec(text);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

const criterionLabels: Record<string, string> = {
  clarity: 'Dễ hiểu',
  support: 'Hỗ trợ học sinh',
  fairness: 'Chấm công bằng',
  friendliness: 'Thân thiện',
  workload: 'Lượng bài tập',
};

/** Tên tiêu chí hiển thị; tiêu chí mới do trường thêm dùng chính khoá đó. */
export function criterionLabel(key: string) {
  return criterionLabels[key] ?? key;
}

export function formatScore(value: number | null) {
  return value === null ? '–' : value.toFixed(1).replace('.', ',');
}
