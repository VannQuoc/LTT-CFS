import type { StoryOverlay } from '@/shared/api/story-client';

/**
 * Chữ phủ trên story theo 4 kiểu chữ và 3 kiểu nền (Plan 2 §8.6, §3.2). Người
 * tắt font trang trí vẫn đọc được vì mỗi vai trò font có font dự phòng.
 */
export function StoryOverlayText({
  overlay,
  preview = false,
}: {
  overlay: StoryOverlay;
  preview?: boolean;
}) {
  return (
    <p
      className="story-text"
      data-style={overlay.style}
      data-background={overlay.background}
      data-preview={preview || undefined}
    >
      <span>{overlay.text}</span>
    </p>
  );
}
