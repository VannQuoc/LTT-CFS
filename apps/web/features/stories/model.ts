import type {
  StoryBackground,
  StoryPerson,
  StoryReaction,
  StoryRing,
  StoryStyle,
} from '../../shared/api/story-client';

/**
 * Nhịp phát phía client, không phải tham số vận hành: server không quy định thời
 * gian hiện một ảnh story. Video phát theo độ dài thật của tệp.
 */
export const storyTiming = { imageMs: 5000, holdMs: 220, swipeClosePx: 80 };

export const ringsKey = ['stories', 'rings'] as const;

export const styleLabels: Record<StoryStyle, string> = {
  normal: 'Thường',
  rounded: 'Tròn',
  handwritten: 'Viết tay',
  highlight: 'Nổi bật',
};
export const backgroundLabels: Record<StoryBackground, string> = {
  none: 'Không nền',
  pill: 'Viên thuốc',
  color: 'Nền màu',
};
export const reactions: { id: StoryReaction; emoji: string; label: string }[] =
  [
    { id: 'love', emoji: '❤️', label: 'Thương' },
    { id: 'haha', emoji: '😂', label: 'Haha' },
    { id: 'wow', emoji: '😮', label: 'Wow' },
    { id: 'sad', emoji: '😢', label: 'Buồn' },
    { id: 'like', emoji: '👍', label: 'Thích' },
    { id: 'angry', emoji: '😡', label: 'Phẫn nộ' },
  ];

export function personName(person: StoryPerson | undefined) {
  return person?.displayName || 'Người dùng LTT CFS';
}

/**
 * Tác giả kế tiếp sau khi xem hết story của `current`: ưu tiên người còn story
 * chưa xem, theo thứ tự của dải story; hết thì `null` để đóng trình xem.
 */
export function nextAuthor(rings: StoryRing[], current: string) {
  const index = rings.findIndex((ring) => ring.authorId === current);
  const after = rings.slice(index + 1);
  return (after.find((ring) => ring.unseen) ?? null)?.authorId ?? null;
}

/** Tác giả đứng trước, để chạm trái ở story đầu tiên quay lại người trước. */
export function previousAuthor(rings: StoryRing[], current: string) {
  const index = rings.findIndex((ring) => ring.authorId === current);
  return index > 0 ? rings[index - 1]!.authorId : null;
}

/** Story đầu tiên chưa xem; xem hết rồi thì bắt đầu lại từ đầu. */
export function startIndex(items: { seen: boolean }[]) {
  const index = items.findIndex((item) => !item.seen);
  return index === -1 ? 0 : index;
}
