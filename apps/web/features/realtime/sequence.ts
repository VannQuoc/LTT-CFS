/**
 * Thứ tự `pts` của một tài khoản (docs/api/realtime.md): bỏ bản trùng, phát hiện
 * khoảng trống để gọi đồng bộ. Không phụ thuộc trình duyệt để test được.
 */
export type Verdict = 'apply' | 'duplicate' | 'gap';

export function judge(last: number | null, pts: number): Verdict {
  if (last === null) return 'gap';
  if (pts <= last) return 'duplicate';
  return pts === last + 1 ? 'apply' : 'gap';
}

/** Thời gian chờ kết nối lại: tăng gấp đôi, có trần, thêm nhiễu để tránh dồn. */
export function backoff(attempt: number, random = Math.random()) {
  const base = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
  return Math.round(base * (0.5 + random / 2));
}
