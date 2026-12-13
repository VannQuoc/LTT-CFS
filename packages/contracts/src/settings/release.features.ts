import { defineFeatureSection, toggle } from './registry.js';

export const releaseFeatures = defineFeatureSection(
  'release',
  'Phát hành dần',
  {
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
