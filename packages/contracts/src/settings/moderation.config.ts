import { z } from 'zod';
import { moderationRules } from '../moderation-wire.js';
import { config, defineConfigSection } from './registry.js';

const defaultRules = [
  ['spam', 'Tin rác', 'Không đăng lặp lại nội dung hoặc quảng cáo gây phiền.'],
  ['harassment', 'Quấy rối', 'Không bắt nạt, quấy rối hoặc nhắm vào cá nhân.'],
  ['hate', 'Thù ghét', 'Không công kích người khác dựa trên danh tính của họ.'],
  [
    'nudity',
    'Nội dung khỏa thân',
    'Không chia sẻ nội dung tình dục hoặc khỏa thân.',
  ],
  ['threat', 'Đe dọa', 'Không đe dọa hoặc cổ vũ gây hại cho người khác.'],
  [
    'personal_information',
    'Thông tin cá nhân',
    'Không công khai thông tin riêng tư khi chưa được đồng ý.',
  ],
  [
    'self_harm',
    'Tự làm hại',
    'Báo cáo nội dung có dấu hiệu nguy cơ tự làm hại.',
  ],
  [
    'immediate_danger',
    'Nguy hiểm tức thời',
    'Báo cáo dấu hiệu nguy hiểm tức thời đối với tính mạng.',
  ],
  ['other', 'Vi phạm khác', 'Chọn nếu các mục trên chưa mô tả được vấn đề.'],
] as const;

export const moderationConfig = defineConfigSection(
  'moderation',
  'Kiểm duyệt',
  {
    'moderation.rules': config(
      moderationRules,
      defaultRules.map(([id, title, description], order) => ({
        id,
        title,
        description,
        order,
        active: true,
      })),
      'Quy tắc cộng đồng',
      'Danh sách quy tắc cho biểu mẫu báo cáo và xử lý hồ sơ. Giá trị cấp trường thay cả danh sách cấp hệ thống.',
      ['moderation'],
      { scopes: ['platform', 'school'], risk: 'high' },
    ),
    'moderation.retention.intervalHours': config(
      z.int().min(1),
      24,
      'Chu kỳ dọn hồ sơ',
      'Số giờ giữa hai lần dọn hồ sơ và nhật ký.',
      ['moderation'],
    ),
    'moderation.retention.batchSize': config(
      z.int().min(1).max(1000),
      250,
      'Lô dọn hồ sơ',
      'Số hồ sơ và mục nhật ký tối đa trong mỗi lô dọn.',
      ['moderation'],
    ),
    'moderation.queue.claimMinutes': config(
      z.int().min(1),
      10,
      'Thời gian giữ hồ sơ',
      'Số phút hồ sơ được dành cho người nhận xử lý.',
      ['moderation'],
    ),
    'moderation.queue.pageSize': config(
      z.int().min(1).max(100),
      30,
      'Số hồ sơ mỗi trang',
      'Số hồ sơ kiểm duyệt mỗi trang.',
      ['moderation'],
    ),
    'moderation.queue.urgentMinutes': config(
      z.int().min(1),
      30,
      'Hạn hồ sơ khẩn',
      'Hạn xử lý hồ sơ khẩn tính theo phút.',
      ['moderation'],
    ),
    'moderation.queue.urgentGuidance': config(
      z.string().trim().min(1).max(500),
      'Liên hệ nhà trường ngay khi có nguy hiểm tới tính mạng hoặc dấu hiệu tự hại.',
      'Hướng dẫn xử lý hồ sơ khẩn',
      'Nội dung hiển thị cho người kiểm duyệt khi hồ sơ có mức ưu tiên khẩn.',
      ['moderation'],
      { risk: 'high' },
    ),
    'moderation.queue.highMinutes': config(
      z.int().min(1),
      240,
      'Hạn hồ sơ ưu tiên cao',
      'Hạn xử lý hồ sơ ưu tiên cao tính theo phút.',
      ['moderation'],
    ),
    'moderation.queue.normalMinutes': config(
      z.int().min(1),
      1440,
      'Hạn hồ sơ thường',
      'Hạn xử lý hồ sơ thường tính theo phút.',
      ['moderation'],
    ),
    'moderation.report.windowMinutes': config(
      z.int().min(1),
      60,
      'Cửa sổ báo cáo',
      'Khoảng thời gian tính giới hạn báo cáo của từng người.',
      ['moderation'],
      { unit: 'phút' },
    ),
    'moderation.report.maxPerWindow': config(
      z.int().min(1),
      10,
      'Giới hạn gửi báo cáo',
      'Số báo cáo mới một người có thể gửi trong mỗi cửa sổ.',
      ['moderation'],
    ),
    'moderation.queue.highPriorityReports': config(
      z.int().min(1),
      5,
      'Ngưỡng ưu tiên theo lượt báo cáo',
      'Số người báo cáo khác nhau để nâng hồ sơ lên mức cao.',
      ['moderation'],
    ),
    'moderation.queue.highPriorityReach': config(
      z.int().min(1),
      100,
      'Ngưỡng ưu tiên theo độ lan truyền',
      'Mức lan truyền của nội dung để nâng hồ sơ lên mức cao.',
      ['moderation'],
    ),
    'moderation.sensitiveReportThreshold': config(
      z.int().min(1),
      3,
      'Ngưỡng báo cáo nhạy cảm',
      'Số người báo cáo khác nhau để tự che ảnh.',
      ['moderation'],
    ),
    'moderation.appealDays': config(
      z.int().min(1),
      14,
      'Hạn gửi kháng nghị',
      'Thời hạn người dùng có thể gửi kháng nghị.',
      ['moderation'],
      { unit: 'ngày' },
    ),
  },
);
