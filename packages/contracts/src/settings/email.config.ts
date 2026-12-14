import { z } from 'zod';
import { resendWebhookBodyCeilingBytes } from '../email-wire.js';
import {
  config,
  defineConfigSection,
  defineFeatureSection,
  toggle,
} from './registry.js';

export const emailConfig = defineConfigSection('email', 'Email', {
  'email.senderAddress': config(
    z.email().nullable(),
    null,
    'Địa chỉ gửi',
    'Địa chỉ thuộc tên miền đã xác minh với Resend. Bỏ trống để dùng cấu hình triển khai cũ.',
    ['identity'],
    { risk: 'high' },
  ),
  'email.notification.copy': config(
    z.strictObject({
      subject: z
        .string()
        .trim()
        .min(1)
        .max(160)
        .regex(/^[^\r\n]+$/u),
      body: z.string().trim().min(1).max(1000),
    }),
    {
      subject: 'Thông báo mới · LTT Confession',
      body: 'Bạn có thông báo mới trên LTT Confession.',
    },
    'Nội dung email thông báo',
    'Tiêu đề và lời nhắc dạng văn bản. Liên kết ứng dụng và hủy nhận do máy chủ thêm.',
    ['identity'],
    { risk: 'high' },
  ),
  'email.webhook.maxBodyBytes': config(
    z.int().min(1024).max(resendWebhookBodyCeilingBytes),
    65536,
    'Kích thước webhook email',
    'Số byte tối đa Gateway chuyển để xác minh chữ ký.',
    ['gateway'],
    { unit: 'byte' },
  ),
  'email.webhook.maxRecipients': config(
    z.int().min(1).max(50),
    50,
    'Số đích tối đa mỗi webhook',
    'Chặn payload webhook chứa nhiều hơn số đích cho phép.',
    ['identity'],
  ),
  'email.webhook.toleranceSeconds': config(
    z.int().min(1).max(300),
    300,
    'Cửa sổ chữ ký webhook',
    'Sai lệch đồng hồ tối đa của chữ ký Svix.',
    ['identity'],
    { unit: 'giây', risk: 'high' },
  ),
  'email.notification.retryMs': config(
    z.int().min(100).max(3600000),
    1000,
    'Khoảng chờ thử gửi lại',
    'Khoảng chờ sau lỗi tạm thời của hàng đợi email.',
    ['notification'],
    { unit: 'ms' },
  ),
  'email.notification.pollMs': config(
    z.int().min(100).max(60000),
    1000,
    'Chu kỳ hàng đợi email',
    'Thời gian giữa các lượt xử lý hàng đợi.',
    ['notification'],
    { unit: 'ms' },
  ),
  'email.notification.upstreamTimeoutMs': config(
    z.int().min(100).max(60000),
    5000,
    'Hạn chờ Identity gửi thư',
    'Thời gian Notification chờ tuyến gửi của Identity.',
    ['notification'],
    { unit: 'ms' },
  ),
  'email.transport': config(
    z.enum(['log', 'resend']),
    'log',
    'Kênh gửi email',
    'Chọn ghi nhận loại thư hoặc gửi email qua Resend.',
    ['identity', 'notification'],
    { risk: 'high' },
  ),
  'email.dailyCap': config(
    z.int().min(1).max(100000),
    100,
    'Trần email mỗi ngày',
    'Số lượt gửi tối đa mỗi ngày UTC.',
    ['identity'],
  ),
  'email.securityReserve': config(
    z.int().min(0).max(100000),
    20,
    'Dự phòng email bảo mật',
    'Phần của trần ngày dành cho email bảo mật và OTP.',
    ['identity'],
  ),
  'email.notification.rateWindowSeconds': config(
    z.int().min(60).max(86400),
    3600,
    'Cửa sổ hạn mức email thông báo',
    'Độ dài cửa sổ trượt cho hạn mức gửi đến mỗi người.',
    ['identity'],
    { unit: 'giây' },
  ),
  'email.notification.maxPerHour': config(
    z.int().min(1).max(100),
    4,
    'Email trong cửa sổ hạn mức',
    'Giới hạn email cho mỗi người nhận trong cửa sổ đã đặt.',
    ['identity'],
  ),
  'email.notification.batchSize': config(
    z.int().min(1).max(500),
    20,
    'Cỡ lô email thông báo',
    'Số thông báo tối đa xử lý trong một lượt.',
    ['notification'],
  ),
  'email.notification.maxAgeHours': config(
    z.int().min(1).max(23),
    20,
    'Hạn gửi email thông báo',
    'Bỏ qua thư chờ quá hạn.',
    ['notification'],
    { unit: 'hours' },
  ),
  'email.unsubscribe.ttlDays': config(
    z.int().min(1).max(365),
    30,
    'Hạn liên kết hủy nhận',
    'Số ngày có thể dùng liên kết hủy nhận email.',
    ['identity'],
  ),
  'email.sendTimeoutMs': config(
    z.int().min(100).max(10000),
    2000,
    'Hạn chờ gửi email',
    'Thời gian chờ phản hồi của nhà cung cấp cho mỗi lần gửi.',
    ['identity'],
    { unit: 'ms' },
  ),
  'email.sendRetries': config(
    z.int().min(0).max(3),
    1,
    'Số lần thử gửi email lại',
    'Số lần thử lại sau lỗi tạm thời của nhà cung cấp.',
    ['identity'],
  ),
  'email.sendRetryDelayMs': config(
    z.int().min(100).max(5000),
    500,
    'Khoảng chờ gửi email lại',
    'Thời gian chờ giữa hai lần gửi khi nhà cung cấp gặp lỗi tạm thời.',
    ['identity'],
    { unit: 'ms' },
  ),
  'email.stagingAllowlist': config(
    z.array(z.email()),
    [],
    'Danh sách nhận email thử',
    'Giới hạn người nhận email trên staging.',
    ['notification', 'identity'],
    { risk: 'high' },
  ),
});

export const emailFeatures = defineFeatureSection('email', 'Email', {
  'email.security.bypassSuppression': toggle(
    false,
    'Gửi thư bảo mật tới địa chỉ bị chặn',
    'Cho phép OTP và thư bảo mật đi qua sổ chặn địa chỉ. Thư thông báo và thư xuất dữ liệu vẫn bị chặn.',
    ['platform'],
    ['identity'],
    { risk: 'high', failClosedValue: false },
  ),
});
