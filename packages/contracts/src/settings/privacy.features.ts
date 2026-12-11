import { z } from 'zod';
import { defineFeatureSection, toggle } from './registry.js';
import { profileVisibility, socialLinksVisibility } from '../community-wire.js';

export const privacyFeatures = defineFeatureSection(
  'privacy',
  'Quyền riêng tư',
  {
    'privacy.profileVisibility': {
      schema: profileVisibility,
      default: 'school',
      label: 'Ai được xem hồ sơ',
      description:
        'Cho khách, thành viên cùng trường hoặc người theo dõi xem hồ sơ.',
      scopes: ['user'],
      readers: ['community'],
      apply: 'live',
      risk: 'normal',
      failClosedValue: 'followers',
    },
    'privacy.socialLinksVisibility': {
      schema: socialLinksVisibility,
      default: 'signed_in',
      label: 'Ai được xem liên kết hồ sơ',
      description: 'Chọn khách, người có phiên hoặc chỉ chủ hồ sơ.',
      scopes: ['user'],
      readers: ['community'],
      apply: 'live',
      risk: 'normal',
      failClosedValue: 'self',
    },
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
