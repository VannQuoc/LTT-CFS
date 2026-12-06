import { z } from 'zod';
import { defineFeatureSection, toggle } from './registry.js';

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
    'notification.push.caseOutcome': toggle(
      false,
      'Push kết quả báo cáo',
      'Gửi tín hiệu khi báo cáo được xử lý.',
      ['user'],
      ['notification'],
      { failClosedValue: false },
    ),
    'notification.quietHours': {
      schema: notificationQuietHours,
      default: null,
      label: 'Giờ yên lặng',
      description:
        'Giờ bắt đầu và kết thúc theo giờ Việt Nam. Bỏ trống để dùng mặc định.',
      scopes: ['user'],
      readers: ['notification'],
      apply: 'live',
      risk: 'normal',
    },
  },
);
