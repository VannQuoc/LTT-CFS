import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const moderationConfig = defineConfigSection(
  'moderation',
  'Kiểm duyệt',
  {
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
