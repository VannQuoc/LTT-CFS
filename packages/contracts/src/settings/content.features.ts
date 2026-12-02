import { defineFeatureSection, toggle } from './registry.js';

export const contentFeatures = defineFeatureSection(
  'content',
  'Bài viết và confession',
  {
    'content.confession.enabled': toggle(
      true,
      'Cho gửi confession',
      'Cho phép gửi confession trong trường.',
      ['school'],
      ['content'],
    ),
    'content.confession.preApproval': toggle(
      false,
      'Duyệt confession trước',
      'Đưa confession vào hàng đợi trước khi đăng.',
      ['school'],
      ['content'],
    ),
    'content.confession.randomDelay': toggle(
      false,
      'Chờ ngẫu nhiên trước khi đăng',
      'Trì hoãn thời điểm hiện confession theo khoảng đã cấu hình.',
      ['school'],
      ['content'],
    ),
  },
);
