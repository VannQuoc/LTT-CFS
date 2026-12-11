/** Hạt màu giấy: theo số #CFS khi có, nếu chưa thì theo ID công khai (UUID v4 ngẫu nhiên). */
export function noteColorSeed(item: { id: string; confessionNumber?: number }) {
  if (item.confessionNumber !== undefined) return item.confessionNumber;
  const tail = Number.parseInt(item.id.replaceAll('-', '').slice(-6), 16);
  return Number.isFinite(tail) ? tail : 0;
}
