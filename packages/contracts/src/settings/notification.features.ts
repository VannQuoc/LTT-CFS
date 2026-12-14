import { z } from 'zod';
import { defineFeatureSection, toggle } from './registry.js';
import {
  notificationEmailPreference,
  notificationEmailType,
} from '../email-wire.js';
import type { NotificationEmailPreference } from '../email-wire.js';

const emailLabels = {
  comment: 'Bình luận mới',
  reply: 'Phản hồi bình luận',
  reaction: 'Lượt bày tỏ cảm xúc',
  mention: 'Lượt nhắc tên',
  post_removed: 'Bài bị gỡ',
  follow: 'Người theo dõi mới',
  friend_request: 'Lời mời kết bạn',
  friend_accept: 'Lời mời kết bạn được chấp nhận',
  join_approved: 'Yêu cầu tham gia được duyệt',
  join_rejected: 'Yêu cầu tham gia bị từ chối',
  place_approved: 'Địa điểm đề xuất được duyệt',
  place_rejected: 'Địa điểm đề xuất bị từ chối',
  timetable_changed: 'Thời khoá biểu mới',
  case_outcome: 'Kết quả xử lý báo cáo',
  appeal_decision: 'Kết quả kháng nghị',
};
const emailPreferences = Object.fromEntries(
  notificationEmailType.options.map((type) => [
    notificationEmailPreference(type),
    {
      ...toggle(
        false,
        `Email · ${emailLabels[type]}`,
        'Gửi email cho loại thông báo này.',
        ['platform', 'user'],
        ['notification'],
        { failClosedValue: false, risk: 'high' },
      ),
      lockable: false,
    },
  ]),
) as Record<NotificationEmailPreference, ReturnType<typeof toggle>>;

const groupedActivity = {
  comment: ['comment', true],
  reply: ['reply', true],
  reaction: ['reaction', true],
  mention: ['mention', true],
  follow: ['follow', true],
  friend_request: ['friendRequest', false],
  friend_accept: ['friendAccept', false],
} as const;
type GroupableActivity = keyof typeof groupedActivity;
const grouping = Object.fromEntries(
  (Object.keys(groupedActivity) as GroupableActivity[]).map((type) => [
    `notification.group.${groupedActivity[type][0]}`,
    toggle(
      groupedActivity[type][1],
      `Gộp thông báo · ${emailLabels[type]}`,
      'Gộp các hoạt động cùng đối tượng trong cửa sổ gộp.',
      ['platform'],
      ['notification'],
    ),
  ]),
) as Record<
  `notification.group.${(typeof groupedActivity)[GroupableActivity][0]}`,
  ReturnType<typeof toggle>
>;

export function notificationGroupingKey(type: string) {
  return Object.hasOwn(groupedActivity, type)
    ? (`notification.group.${groupedActivity[type as GroupableActivity][0]}` as const)
    : undefined;
}

export const notificationQuietHours = z
  .strictObject({
    start: z.int().min(0).max(23),
    end: z.int().min(0).max(23),
  })
  .nullable();

export const notificationFeatures = defineFeatureSection(
  'notification',
  'Thông báo',
  {
    ...emailPreferences,
    ...grouping,
    'notification.push.caseOutcome': toggle(
      false,
      'Push kết quả báo cáo',
      'Gửi tín hiệu khi báo cáo được xử lý.',
      ['user'],
      ['notification'],
      { failClosedValue: false },
    ),
    'notification.push.message': toggle(
      false,
      'Push tin nhắn mới',
      'Gửi tín hiệu khi có tin nhắn mới và người nhận đang ngoại tuyến.',
      ['user'],
      ['notification'],
      { failClosedValue: false },
    ),
    'notification.quietHours': {
      schema: notificationQuietHours,
      default: null,
      label: 'Giờ yên lặng',
      description:
        'Giờ bắt đầu và kết thúc theo múi giờ do quản trị cấu hình. Bỏ trống để dùng mặc định.',
      scopes: ['user'],
      readers: ['notification'],
      apply: 'live',
      risk: 'normal',
    },
  },
);
