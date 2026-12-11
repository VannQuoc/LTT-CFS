import { z } from 'zod';
import { defineFeatureSection, toggle } from './registry.js';

export const privacyFeatures = defineFeatureSection(
  'privacy',
  'Quyền riêng tư',
  {
    'privacy.searchable': toggle(
      true,
      'Xuất hiện khi tìm tài khoản',
      'Cho người khác tìm tài khoản cá nhân bằng tên hoặc handle.',
      ['user'],
      ['community'],
      { risk: 'high', failClosedValue: false },
    ),
    'privacy.privateAccount': toggle(
      false,
      'Tài khoản riêng tư',
      'Giới hạn bài cá nhân cho người theo dõi đã được duyệt.',
      ['user'],
      ['content', 'community', 'media'],
      { failClosedValue: true, maxStaleSeconds: 60 },
    ),
    'privacy.showOnline': toggle(
      true,
      'Hiện trạng thái online',
      'Cho người có quyền xem trạng thái hoạt động.',
      ['user'],
      ['realtime'],
      { failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'privacy.dmFrom': {
      schema: z.enum(['everyone', 'friends']),
      default: 'everyone',
      label: 'Ai được nhắn tin cho tôi',
      description: 'Người lạ gửi vào hộp yêu cầu khi cho phép mọi người.',
      scopes: ['user'],
      readers: ['messaging'],
      apply: 'live',
      risk: 'normal',
      failClosedValue: 'friends',
      maxStaleSeconds: 60,
    },
  },
);
