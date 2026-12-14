/** Kích thước mới giữ tỉ lệ, cạnh dài nhất không quá `max`; ảnh nhỏ giữ nguyên. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

const passThrough = new Set(['image/gif']);

/**
 * Nén ảnh trên máy trước khi tải lên (Plan 2 §10): thu về cạnh dài tối đa rồi mã
 * hoá WebP. Vẽ lại qua canvas cũng bỏ EXIF (gồm toạ độ GPS) khỏi tệp gửi đi.
 * GIF giữ nguyên để không mất ảnh động.
 */
export async function prepareImage(
  file: File,
  maxSide = 2048,
  quality = 0.85,
): Promise<{ blob: Blob; type: 'image/webp' | 'image/gif' }> {
  if (passThrough.has(file.type)) return { blob: file, type: 'image/gif' };
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  try {
    const size = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas_unavailable');
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    );
    if (!blob || blob.type !== 'image/webp') throw new Error('encode_failed');
    return { blob, type: 'image/webp' };
  } finally {
    bitmap.close();
  }
}

/**
 * URL xem trước cho tệp người dùng vừa chọn. Chỉ nhận URL `blob:` do trình duyệt
 * cấp, để `src` không bao giờ nhận lược đồ khác (ví dụ `javascript:`).
 */
export function localPreview(file: Blob): string | undefined {
  const url = URL.createObjectURL(file);
  if (url.startsWith('blob:')) return url;
  URL.revokeObjectURL(url);
  return undefined;
}
