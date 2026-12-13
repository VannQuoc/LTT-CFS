import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const messagingConfig = defineConfigSection('messaging', 'Tin nhắn', {
  'messaging.conversation.limits': config(
    z.strictObject({
      members: z.int().min(2).max(200),
      titleLength: z.int().min(1).max(200),
      pageSize: z.int().min(1).max(100),
      requestMessages: z.int().min(1).max(5),
      muteDays: z.int().min(1).max(365),
    }),
    {
      members: 200,
      titleLength: 100,
      pageSize: 30,
      requestMessages: 1,
      muteDays: 365,
    },
    'Giới hạn hội thoại',
    'Cỡ nhóm, tiêu đề, số dòng mỗi trang, số tin khi chờ duyệt và hạn tắt tiếng.',
    ['messaging', 'community'],
  ),
  'messaging.message.recallMinutes': config(
    z.int().min(1).max(1440),
    15,
    'Hạn thu hồi tin nhắn',
    'Số phút người gửi được thu hồi tin.',
    ['messaging'],
    { unit: 'phút' },
  ),
  'messaging.receipt.flush': config(
    z.strictObject({
      coalesceMs: z.int().min(100).max(10000),
      pollMs: z.int().min(100).max(10000),
      batchSize: z.int().min(1).max(500),
      capacity: z.int().min(1).max(100000),
    }),
    { coalesceMs: 1500, pollMs: 250, batchSize: 100, capacity: 20000 },
    'Gộp cập nhật đã nhận và đã xem',
    'Khoảng gộp, nhịp quét tính bằng mili giây, cỡ lô và số hồ sơ chờ tối đa mỗi replica.',
    ['messaging'],
  ),
  'messaging.retention.pollMinutes': config(
    z.int().min(1).max(1440),
    60,
    'Chu kỳ dọn tin nhắn thu hồi',
    'Số phút giữa các lượt dọn nội dung đã hết hạn lưu.',
    ['messaging'],
    { unit: 'phút' },
  ),
  'messaging.message.maxLength': config(
    z.int().min(1).max(16000),
    4000,
    'Độ dài tin nhắn',
    'Số ký tự tối đa mỗi tin nhắn.',
    ['messaging'],
    { unit: 'ký tự' },
  ),
  'messaging.viewOnce.unopenedDays': config(
    z.int().min(1).max(7),
    7,
    'Hạn ảnh chưa mở',
    'Hạn của ảnh xem một lần khi chưa mở.',
    ['messaging'],
    { unit: 'ngày' },
  ),
  'messaging.viewOnce.reportHours': config(
    z.int().min(1).max(24),
    24,
    'Hạn giữ ảnh đã mở',
    'Thời gian giữ ảnh đã mở để xử lý báo cáo.',
    ['messaging'],
    { unit: 'giờ' },
  ),
});
