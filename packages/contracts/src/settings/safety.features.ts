import { defineFeatureSection, toggle } from './registry.js';

export const safetyFeatures = defineFeatureSection(
  'safety',
  'Nội dung nhạy cảm và an toàn',
  {
    'safety.scanner.enabled': toggle(
      true,
      'Quét ảnh tự động',
      'Cho phép bộ quét phân loại mức nhạy cảm của ảnh.',
      ['platform', 'school'],
      ['media'],
      { risk: 'high', failClosedValue: true, maxStaleSeconds: 60 },
    ),
    'safety.restricted.hideUntilReviewed': toggle(
      true,
      'Ẩn ảnh chờ kiểm duyệt',
      'Ẩn ảnh khoả thân hoặc tình dục cho tới khi kiểm duyệt xong.',
      ['platform', 'school'],
      ['media', 'content', 'web'],
      {
        risk: 'high',
        recommended: true,
        offWarning: 'Ảnh sẽ được che mờ và chỉ hiện khi người xem bấm xem.',
        failClosedValue: true,
        maxStaleSeconds: 60,
      },
    ),
    'safety.sensitive.warn': toggle(
      true,
      'Cảnh báo ảnh nhạy cảm',
      'Yêu cầu xác nhận trước khi hiện ảnh nhạy cảm.',
      ['school', 'user'],
      ['media', 'content', 'web'],
      { failClosedValue: true, maxStaleSeconds: 60 },
    ),
  },
);
