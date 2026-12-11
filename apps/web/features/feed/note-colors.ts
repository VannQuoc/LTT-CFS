import type { PostItem } from '@/shared/api/p1-client';
import { noteColorSeed } from '../confession/note-color';

/**
 * Chọn màu giấy cho từng confession: lấy từ số #CFS hoặc ID, rồi lệch một bậc nếu
 * trùng màu với confession ngay trước đó (F03.R2, việc của client khi hiển thị).
 */
export function noteColors(items: readonly PostItem[]) {
  const colors = new Map<string, number>();
  let previous: number | undefined;
  for (const item of items) {
    if (!item.anonymous) continue;
    let color = ((noteColorSeed(item) % 6) + 6) % 6;
    if (color === previous) color = (color + 1) % 6;
    colors.set(item.id, color);
    previous = color;
  }
  return colors;
}
