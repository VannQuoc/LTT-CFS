import { z } from 'zod';
import { socialPlatform } from '../community-wire.js';
import {
  config,
  defineConfigSection,
  defineFeatureSection,
  toggle,
} from './registry.js';

export const webGuestConfig = defineConfigSection(
  'web',
  'Xem nội dung không cần phiên',
  {
    'web.guest.shareTtlHours': config(
      z.int().min(1).max(720),
      168,
      'Hạn liên kết khách',
      'Số giờ liên kết chia sẻ còn hiệu lực.',
      ['community'],
    ),
    'web.guest.freeViews': config(
      z.int().min(0).max(30),
      3,
      'Số bài xem thêm của khách',
      'Số bài công khai có tên tối đa trong bản xem trước hồ sơ.',
      ['content'],
    ),
    'web.guest.rateLimitPerMin': config(
      z.int().min(1).max(600),
      30,
      'Lượt xem khách mỗi phút',
      'Giới hạn bản xem trước theo IP tại Gateway.',
      ['gateway'],
    ),
  },
);
export const profileConfig = defineConfigSection('profile', 'Hồ sơ', {
  'profile.socialLinks.max': config(
    z.int().min(0).max(30),
    8,
    'Số liên kết mạng xã hội',
    'Số liên kết tối đa trên một hồ sơ.',
    ['community'],
  ),
  'profile.socialLinks.hosts': config(
    z.partialRecord(
      socialPlatform,
      z.array(z.string().regex(/^[a-z0-9.-]+$/u)).max(100),
    ),
    {
      facebook: ['facebook.com', 'www.facebook.com'],
      instagram: ['instagram.com', 'www.instagram.com'],
      threads: [
        'threads.com',
        'www.threads.com',
        'threads.net',
        'www.threads.net',
      ],
      tiktok: ['tiktok.com', 'www.tiktok.com'],
      locket: ['locket.camera'],
      zalo: ['zalo.me'],
      telegram: ['t.me'],
      x: ['x.com', 'twitter.com'],
      youtube: ['youtube.com', 'www.youtube.com', 'youtu.be'],
      discord: ['discord.com', 'discord.gg'],
      github: ['github.com'],
      spotify: ['open.spotify.com'],
    },
    'Tên miền liên kết hồ sơ',
    'Tên miền HTTPS được phép theo từng loại mạng; website riêng dùng danh sách do quản trị viên đặt.',
    ['community'],
  ),
});
export const profileFeatures = defineFeatureSection('profile', 'Hồ sơ', {
  'profile.socialLinks': toggle(
    true,
    'Liên kết trên hồ sơ',
    'Cho phép chỉnh sửa và hiển thị liên kết đã lưu.',
    ['platform'],
    ['community'],
  ),
});
export const confessionGuestFeatures = defineFeatureSection(
  'confession',
  'Confession công khai',
  {
    'confession.publicWeb': toggle(
      false,
      'Cho khách xem confession',
      'Mở bản xem trước confession công khai đã duyệt cho khách.',
      ['school'],
      ['content'],
    ),
  },
);
