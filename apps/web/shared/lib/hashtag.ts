/**
 * Khoá hashtag giống hệt Content (`services/content/.../domain/hashtags.ts`): chữ
 * thường, bỏ dấu, `đ` thành `d`. Client chỉ dùng để nhận ra các lần viết khác nhau
 * của một thẻ mà server đã trả trong `hashtags`, không tự tạo thẻ mới.
 */
export function hashtagKey(tag: string) {
  return tag
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd')
    .normalize('NFC');
}

/** Cùng mẫu với server: không nhận `#` dính liền sau chữ, số hoặc `#` khác. */
export const hashtagPattern =
  /(?<![\p{L}\p{N}\p{M}_#])#([\p{L}\p{N}_][\p{L}\p{N}\p{M}_]*)/gu;
