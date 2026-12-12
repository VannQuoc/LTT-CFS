import type { AdminAccess } from '../../auth/model/admin-access';
import { P1Error } from '../../../shared/api/p1-client';
import type {
  ActionKind,
  ModerationCase,
  ModerationScope,
} from '../api/moderation-client';

/** Một hàng đợi kiểm duyệt mà tài khoản đang mở được. */
export type Queue = {
  scope: ModerationScope;
  name: string;
  href: string;
  hint: string;
};

export function queueHref(scope: ModerationScope) {
  return scope.tier === 'platform'
    ? '/admin/moderation/platform'
    : '/admin/moderation/' + scope.tier + '/' + scope.scopeId;
}

/**
 * Hàng đợi theo quyền: admin hệ thống có hàng đợi hệ thống, mod trường có hàng
 * đợi trường, người quản lý bài hoặc bình luận của nhóm có hàng đợi nhóm.
 * Server vẫn kiểm tra quyền ở từng tuyến; đây chỉ để dựng menu.
 */
export function queuesFor(access: AdminAccess): Queue[] {
  const queues: Queue[] = [];
  if (access.system)
    queues.push({
      scope: { tier: 'platform' },
      name: 'Toàn hệ thống',
      href: queueHref({ tier: 'platform' }),
      hint: 'Bài công khai, bài cho người theo dõi và hồ sơ quá hạn ở cấp dưới.',
    });
  for (const school of access.moderation) {
    const scope = { tier: 'school', scopeId: school.id } as const;
    queues.push({
      scope,
      name: school.name,
      href: queueHref(scope),
      hint: 'Bài trong trường và hồ sơ quá hạn của các nhóm thuộc trường.',
    });
  }
  for (const group of access.groupModeration) {
    const scope = { tier: 'group', scopeId: group.id } as const;
    queues.push({
      scope,
      name: group.name,
      href: queueHref(scope),
      hint: 'Bài và bình luận trong nhóm.',
    });
  }
  return queues;
}

export const tierLabels: Record<string, string> = {
  platform: 'Hệ thống',
  school: 'Trường',
  group: 'Nhóm',
};
export const priorityLabels: Record<string, string> = {
  urgent: 'Khẩn',
  high: 'Ưu tiên cao',
  normal: 'Thường',
};
export const targetLabels: Record<string, string> = {
  post: 'Bài viết',
  comment: 'Bình luận',
  teacher_review: 'Đánh giá giáo viên',
};
export const stateLabels: Record<string, string> = {
  visible: 'Đang hiện',
  hidden: 'Đang ẩn tạm',
  removed: 'Đã gỡ',
  expired: 'Đã hết hạn',
};
export const actionLabels: Record<string, string> = {
  hide: 'Ẩn tạm',
  remove: 'Gỡ nội dung',
  restore: 'Khôi phục',
  warn: 'Cảnh cáo',
  timeout: 'Hạn chế tương tác',
  ban: 'Cấm khỏi nhóm',
  close: 'Đóng hồ sơ',
  'appeal.uphold': 'Kháng nghị: giữ nguyên',
  'appeal.reduce': 'Kháng nghị: giảm nhẹ',
  'appeal.overturn': 'Kháng nghị: huỷ quyết định',
};
export const appealResultLabels: Record<string, string> = {
  uphold: 'Giữ nguyên',
  reduce: 'Giảm nhẹ',
  overturn: 'Huỷ quyết định',
};

/** Hành động chia hai nhóm: xử lý nội dung và xử lý người đăng. */
export const contentActions: ActionKind[] = ['hide', 'remove', 'restore'];
export const memberActions: ActionKind[] = ['warn', 'timeout', 'ban'];
export const actionHints: Record<ActionKind, string> = {
  hide: 'Ẩn khỏi mọi người trong lúc xem xét. Đóng hồ sơ thì nội dung tự hiện lại.',
  remove: 'Gỡ hẳn khỏi trang. Người đăng có thể kháng nghị.',
  restore: 'Hiện lại nội dung đã ẩn hoặc đã gỡ.',
  warn: 'Gửi cảnh cáo cho người đăng, nội dung giữ nguyên.',
  timeout:
    'Người đăng tạm không đăng, bình luận được trong phạm vi này trong số phút bạn nhập.',
  ban: 'Cấm người đăng khỏi nhóm hoặc trường này cho tới khi được gỡ cấm.',
};

/**
 * Timeout và cấm chỉ áp dụng cho tác giả công khai có phạm vi Community.
 * Bài ẩn danh không xử phạt người đăng để không lộ danh tính (docs/api/moderation.md).
 */
export function memberActionBlocked(anonymous: boolean | undefined) {
  return anonymous === true;
}

/** Hồ sơ đang được người khác giữ (chưa hết hạn giữ). */
export function heldByOther(item: ModerationCase, now: number) {
  return (
    !item.claimedByMe &&
    item.claimedUntil !== null &&
    Date.parse(item.claimedUntil) > now
  );
}

export function heldByMe(item: ModerationCase, now: number) {
  return (
    item.claimedByMe &&
    item.claimedUntil !== null &&
    Date.parse(item.claimedUntil) > now
  );
}

/** Đếm ngược thời gian giữ, dạng m:ss. */
export function remaining(until: string | null, now: number) {
  if (!until) return '0:00';
  const seconds = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

const relative = new Intl.RelativeTimeFormat('vi-VN', { numeric: 'auto' });
/** "12 phút trước", "2 ngày trước": đủ để mod biết hồ sơ đợi bao lâu. */
export function since(at: string, now: number) {
  const minutes = Math.round((Date.parse(at) - now) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

/** Hồ sơ chuyển lên từ cấp dưới (quá hạn) khi phạm vi gốc khác hàng đợi đang xem. */
export function escalatedFrom(item: ModerationCase, view: ModerationScope) {
  if (item.scope.tier === view.tier) return undefined;
  return tierLabels[item.scope.tier];
}

/** Câu báo lỗi nói chuyện gì xảy ra và làm gì tiếp (Plan 2 §3.8). */
export function moderationErrorMessage(cause: unknown, queue = false) {
  if (!(cause instanceof P1Error))
    return 'Chưa kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  if (queue && cause.code === 'p1.forbidden')
    return 'Bạn chưa được giao kiểm duyệt ở phạm vi này. Chọn hàng đợi khác ở menu bên trái.';
  switch (cause.code) {
    case 'p1.reauth_required':
      return 'Cần xác thực hai lớp lại trước khi kiểm duyệt ở cấp này. Đăng xuất, đăng nhập lại bằng mã xác thực rồi thử lại.';
    case 'p1.conflict':
      return 'Hồ sơ vừa thay đổi, người khác đang giữ, hoặc thao tác không hợp với hồ sơ (ví dụ đã xử phạt thì không kết luận "không vi phạm"). Đã tải lại, bạn xem rồi thử lại.';
    case 'p1.forbidden':
      return 'Bạn chưa giữ hồ sơ này hoặc chưa có quyền cho thao tác này. Nhận lại hồ sơ rồi thử lại.';
    case 'p1.not_found':
      return 'Hồ sơ không còn trong hàng đợi. Có thể người khác vừa xử lý xong.';
    case 'p1.invalid_request':
      return 'Thông tin chưa hợp lệ. Kiểm tra các ô rồi gửi lại.';
    case 'p1.unavailable':
      return 'Dịch vụ liên quan đang bận nên chưa áp dụng được. Thử lại sau ít phút.';
  }
  if (cause.status === 401 || cause.status === 403)
    return 'Phiên này chưa đủ quyền. Kiểm tra quyền hoặc đăng nhập lại.';
  return 'Chưa thực hiện được. Thử lại sau ít phút.';
}
