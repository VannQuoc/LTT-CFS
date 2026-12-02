import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const messagingConfig = defineConfigSection('messaging', 'Tin nhắn', {
  'messaging.message.maxLength': config(
    z.int().min(1),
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
