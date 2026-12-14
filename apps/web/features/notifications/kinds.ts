import type { NotificationItem } from '@/shared/api/notification-client';

export type NotificationIcon =
  | 'comment'
  | 'reply'
  | 'reaction'
  | 'removed'
  | 'follow'
  | 'friend'
  | 'group'
  | 'shield'
  | 'mention'
  | 'bell';

type Kind = {
  icon: NotificationIcon;
  text: (item: NotificationItem) => string;
  /** Chỉ trỏ tới nơi xác định được từ `objectId`; không đoán đối tượng. */
  href?: (item: NotificationItem) => string;
};

const many = (count: number, one: string, more: (n: number) => string) =>
  count > 1 ? more(count) : one;

const appealOutcome: Record<string, string> = {
  uphold: 'Kháng nghị đã có kết quả: giữ nguyên quyết định.',
  reduce: 'Kháng nghị đã có kết quả: giảm mức xử lý.',
  overturn: 'Kháng nghị đã có kết quả: huỷ quyết định trước đó.',
};

// Registry theo loại (overview.md: loại thông báo là điểm mở rộng). Thông báo
// không lưu người thực hiện nên câu chữ không bao giờ nêu tên ai.
const kinds: Record<string, Kind> = {
  comment: {
    icon: 'comment',
    text: ({ count }) =>
      many(
        count,
        'Có bình luận mới ở bài của bạn.',
        (n) => `${n} bình luận mới ở bài của bạn.`,
      ),
    href: ({ objectId }) => '/p/' + encodeURIComponent(objectId),
  },
  reply: {
    icon: 'reply',
    text: ({ count }) =>
      many(
        count,
        'Có người trả lời bình luận của bạn.',
        (n) => `${n} câu trả lời mới cho bình luận của bạn.`,
      ),
  },
  reaction: {
    icon: 'reaction',
    text: ({ count }) =>
      many(
        count,
        'Có người thả cảm xúc cho nội dung của bạn.',
        (n) => `${n} lượt thả cảm xúc mới cho nội dung của bạn.`,
      ),
  },
  mention: {
    icon: 'mention',
    text: ({ count }) =>
      many(
        count,
        'Có người nhắc đến bạn.',
        (n) => `Bạn được nhắc đến ${n} lần.`,
      ),
  },
  post_removed: {
    icon: 'removed',
    text: () => 'Một bài của bạn đã bị gỡ vì không hợp quy tắc cộng đồng.',
  },
  follow: {
    icon: 'follow',
    text: ({ count }) =>
      many(
        count,
        'Có người mới theo dõi bạn.',
        (n) => `${n} người mới theo dõi bạn.`,
      ),
    href: () => '/me',
  },
  friend_request: { icon: 'friend', text: () => 'Bạn có lời mời kết bạn mới.' },
  friend_accept: {
    icon: 'friend',
    text: () => 'Lời mời kết bạn của bạn đã được chấp nhận.',
  },
  join_approved: {
    icon: 'group',
    text: () => 'Yêu cầu vào nhóm của bạn đã được duyệt.',
  },
  join_rejected: {
    icon: 'group',
    text: () => 'Yêu cầu vào nhóm của bạn chưa được duyệt.',
  },
  appeal_decision: {
    icon: 'shield',
    text: ({ outcome }) =>
      (outcome && appealOutcome[outcome]) ??
      'Kháng nghị của bạn đã có kết quả.',
  },
  case_outcome: {
    icon: 'shield',
    text: () => 'Báo cáo của bạn đã được xử lý. Cảm ơn bạn đã báo.',
  },
};

const fallback: Kind = { icon: 'bell', text: () => 'Bạn có thông báo mới.' };

/** Câu chữ, icon và đường dẫn của một thông báo; loại lạ dùng câu chung. */
export function describeNotification(item: NotificationItem) {
  const kind = Object.hasOwn(kinds, item.type) ? kinds[item.type]! : fallback;
  return { icon: kind.icon, text: kind.text(item), href: kind.href?.(item) };
}
