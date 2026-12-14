import { defineFeatureSection, toggle } from './registry.js';

export const releaseFeatures = defineFeatureSection(
  'release',
  'Phát hành dần',
  {
    'release.viewOnce': toggle(
      false,
      'Ảnh xem một lần',
      'Cho phép mở ảnh trong hội thoại trực tiếp trên một phiên.',
      ['platform'],
      ['messaging'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'release.storyVideo': toggle(
      false,
      'Video story',
      'Cho phép tải MP4 và xử lý trên media-worker.',
      ['platform', 'school'],
      ['media'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'release.stories': toggle(
      false,
      'Story',
      'Mở các tuyến đăng, xem và trả lời story.',
      ['platform'],
      ['content'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'release.realtime': toggle(
      false,
      'Kết nối thời gian thực',
      'Mở kết nối WebSocket và vé vào phiên.',
      ['platform'],
      ['realtime'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'release.messaging': toggle(
      false,
      'Tin nhắn',
      'Bật tuyến nhắn tin cho người dùng đã đăng nhập.',
      ['platform'],
      ['messaging'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'release.campus': toggle(
      false,
      'Campus',
      'Mở Campus theo trường.',
      ['platform', 'school'],
      ['campus'],
      {
        failClosedValue: false,
        maxStaleSeconds: 60,
      },
    ),
  },
);
