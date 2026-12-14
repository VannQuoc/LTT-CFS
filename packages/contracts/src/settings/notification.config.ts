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
    'notification.push.rateWindowSeconds': config(
      z.int().min(60).max(86_400),
      3600,
      'Cửa sổ hạn mức push',
      'Độ dài cửa sổ trượt cho hạn mức gửi đến mỗi người.',
      ['notification'],
      { unit: 'giây' },
    ),
    'notification.push.batchSize': config(
      z.int().min(1).max(500),
      50,
      'Cỡ lô push',
      'Số thông báo push lấy trong một lượt.',
      ['notification'],
    ),
    'notification.push.pollMs': config(
      z.int().min(100).max(60000),
      1000,
      'Chu kỳ hàng đợi push',
      'Khoảng chờ giữa hai lượt xử lý push.',
      ['notification'],
      { unit: 'ms' },
    ),
    'notification.push.maxPerHour': config(
      z.int().min(1),
      10,
      'Số push trong cửa sổ hạn mức',
      'Số thông báo đẩy tối đa cho một người trong cửa sổ đã đặt.',
      ['notification'],
    ),
    'notification.quietUtcOffsetMinutes': config(
      z.int().min(-720).max(840),
      420,
      'Múi giờ tính giờ yên lặng',
      'Độ lệch số phút so với UTC áp dụng cho giờ yên lặng.',
      ['notification'],
      { unit: 'phút' },
    ),
    'notification.push.quietStartHour': config(
      z.int().min(0).max(23),
      22,
      'Bắt đầu giờ yên lặng',
      'Giờ tại múi giờ đã đặt cho thông báo.',
      ['notification'],
    ),
    'notification.push.quietEndHour': config(
      z.int().min(0).max(23),
      7,
      'Kết thúc giờ yên lặng',
      'Giờ tại múi giờ đã đặt cho thông báo.',
      ['notification'],
    ),
    'notification.push.ttlSeconds': config(
      z.int().min(1).max(86400),
      300,
      'Thời hạn push',
      'Số giây dịch vụ push được giữ tín hiệu.',
      ['notification'],
    ),
    'notification.push.vapidTtlSeconds': config(
      z.int().min(1).max(86400),
      3600,
      'Hạn chữ ký Web Push',
      'Thời gian chữ ký VAPID có hiệu lực, tối đa 24 giờ theo RFC 8292.',
      ['notification'],
      { unit: 'giây', risk: 'high' },
    ),
    'notification.push.origins': config(
      z
        .array(
          z.string().refine((value) => {
            const url = URL.parse(value);
            return url?.protocol === 'https:' && url.origin === value;
          }),
        )
        .max(100)
        .nullable(),
      null,
      'Origin nhận Web Push',
      'Danh sách origin HTTPS được phép. Mảng rỗng tắt mọi đích. Bỏ trống để dùng cấu hình triển khai cũ.',
      ['notification'],
      { risk: 'high' },
    ),
    'notification.push.contact': config(
      z
        .string()
        .regex(/^(?:mailto:|https:\/\/)[^\s]+$/u)
        .max(500)
        .nullable(),
      null,
      'Liên hệ VAPID',
      'Địa chỉ mailto hoặc HTTPS cho nhà cung cấp Web Push.',
      ['notification'],
      { risk: 'high' },
    ),
    'notification.push.sendTimeoutMs': config(
      z.int().min(100).max(60000),
      5000,
      'Hạn chờ gửi Web Push',
      'Thời gian chờ nhà cung cấp phản hồi.',
      ['notification'],
      { unit: 'ms' },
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
