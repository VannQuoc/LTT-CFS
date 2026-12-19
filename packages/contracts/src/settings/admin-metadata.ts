import { z } from 'zod';
import type { SettingDefinition } from './registry.js';

const labels: Readonly<Record<string, string>> = {
  academic: 'Khối, khoá và lớp',
  api: 'API',
  audit: 'Nhật ký',
  abuse: 'Chống lạm dụng',
  attachment: 'Tệp đính kèm',
  basemap: 'Nền bản đồ',
  conversation: 'Hội thoại',
  email: 'Email',
  erasure: 'Xóa tài khoản',
  export: 'Xuất dữ liệu',
  gateway: 'Gateway',
  group: 'Nhóm',
  guest: 'Khách',
  handle: 'Tên định danh',
  hash: 'Băm mật khẩu',
  jobs: 'Tác vụ nền',
  login: 'Đăng nhập',
  map: 'Bản đồ',
  member: 'Thành viên',
  message: 'Tin nhắn',
  mfa: 'Xác thực nhiều yếu tố',
  notification: 'Thông báo',
  news: 'Tin trường',
  otp: 'Mã xác minh',
  password: 'Mật khẩu',
  permissions: 'Phân quyền',
  presence: 'Hiện diện',
  places: 'Địa điểm',
  profile: 'Hồ sơ',
  push: 'Thông báo đẩy',
  queue: 'Hàng đợi',
  receipt: 'Biên nhận',
  relation: 'Quan hệ',
  retention: 'Lưu trữ',
  review: 'Đánh giá',
  search: 'Tìm kiếm',
  security: 'Bảo mật',
  signupInvites: 'Mã mời đăng ký',
  socialLinks: 'Liên kết mạng xã hội',
  session: 'Phiên đăng nhập',
  serviceHttp: 'HTTP nội bộ',
  settings: 'Cấu hình',
  staging: 'Môi trường thử',
  story: 'Story',
  sync: 'Đồng bộ',
  throttle: 'Giới hạn tần suất',
  typing: 'Đang gõ',
  timetable: 'Thời khoá biểu',
  unsubscribe: 'Hủy nhận thư',
  viewOnce: 'Xem một lần',
  upload: 'Tải lên',
  webhook: 'Webhook',
  worker: 'Bộ xử lý nền',
};

function addNumericSteps(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  const node = value as Record<string, unknown>;
  for (const child of Object.values(node)) addNumericSteps(child);
  if (node.type === 'integer' || node.type === 'number')
    node['x-step'] = node.multipleOf ?? (node.type === 'integer' ? 1 : 'any');
}

export function adminSettingMetadata(
  category: string,
  key: string,
  setting: SettingDefinition,
) {
  const [, family] = key.split('.');
  const group =
    key.split('.').length > 2 && family && Object.hasOwn(labels, family)
      ? family
      : 'general';
  const schema = z.toJSONSchema(setting.schema, {
    io: 'input',
    unrepresentable: 'any',
  });
  addNumericSteps(schema);
  const unit =
    setting.unit ??
    (key.endsWith('Ms')
      ? 'ms'
      : key.endsWith('Seconds')
        ? 'giây'
        : key.endsWith('Minutes')
          ? 'phút'
          : key.endsWith('Hours')
            ? 'giờ'
            : key.endsWith('Days')
              ? 'ngày'
              : 'không đơn vị');
  return {
    category,
    group,
    groupLabel: labels[group] ?? 'Chung',
    schema,
    unit,
  };
}
