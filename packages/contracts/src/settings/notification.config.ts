import { z } from 'zod';
import { config, defineConfigSection } from './registry.js';

export const notificationConfig = defineConfigSection(
  'notification',
  'Thông báo',
  {
    'notification.pageSize': config(
      z.int().min(1).max(100),
      30,
      'Số thông báo mỗi trang',
      'Số dòng mặc định.',
      ['notification'],
    ),
    'notification.maxPageSize': config(
      z.int().min(1).max(100),
      100,
      'Giới hạn trang thông báo',
      'Số dòng tối đa.',
      ['notification'],
    ),
    'notification.groupWindowMinutes': config(
      z.int().min(1).max(1440),
      60,
      'Cửa sổ gộp thông báo',
      'Số phút gộp cùng loại và đối tượng.',
      ['notification'],
    ),
    'notification.push.maxPerHour': config(
      z.int().min(1),
      10,
      'Số push mỗi giờ',
      'Số thông báo đẩy tối đa cho một người trong một giờ.',
      ['notification'],
    ),
    'notification.push.quietStartHour': config(
      z.int().min(0).max(23),
      22,
      'Bắt đầu giờ yên lặng',
      'Giờ Việt Nam.',
      ['notification'],
    ),
    'notification.push.quietEndHour': config(
      z.int().min(0).max(23),
      7,
      'Kết thúc giờ yên lặng',
      'Giờ Việt Nam.',
      ['notification'],
    ),
    'notification.push.ttlSeconds': config(
      z.int().min(1).max(86400),
      300,
      'Thời hạn push',
      'Số giây dịch vụ push được giữ tín hiệu.',
      ['notification'],
    ),
    'notification.push.maxSubscriptions': config(
      z.int().min(1).max(100),
      5,
      'Số thiết bị nhận push',
      'Số đăng ký trên mỗi tài khoản.',
      ['notification'],
    ),
    'notification.retention.pollMinutes': config(
      z.int().min(1),
      60,
      'Chu kỳ dọn thông báo',
      'Số phút giữa các lượt dọn.',
      ['notification'],
    ),
    'notification.retention.batchSize': config(
      z.int().min(1),
      500,
      'Lô dọn thông báo',
      'Số dòng tối đa trong một lần dọn.',
      ['notification'],
    ),
  },
);
