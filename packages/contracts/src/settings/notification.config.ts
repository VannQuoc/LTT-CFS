import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const notificationConfig = defineConfigSection(
  'notification',
  'Thông báo',
  {
    'notification.push.maxPerHour': config(
      z.int().min(1),
      10,
      'Số push mỗi giờ',
      'Số thông báo đẩy tối đa cho một người trong một giờ.',
      ['notification'],
    ),
  },
);
