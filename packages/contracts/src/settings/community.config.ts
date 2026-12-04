import { z } from 'zod';
import { handle } from '../community-wire.js';
import { config, defineConfigSection } from './registry.js';

export const communityConfig = defineConfigSection(
  'community',
  'Tài khoản và hồ sơ',
  {
    'community.handle.reserveDays': config(
      z.int().min(1).max(365),
      30,
      'Thời gian giữ handle cũ (ngày)',
      'Số ngày giữ handle cũ cho tài khoản từng sử dụng.',
      ['community'],
      { unit: 'ngày' },
    ),
    'community.handle.reserved': config(
      z
        .array(handle)
        .max(200)
        .refine((values) => new Set(values).size === values.length),
      [
        'admin',
        'administrator',
        'api',
        'confession',
        'help',
        'ltt',
        'mod',
        'moderator',
        'root',
        'settings',
        'support',
        'system',
      ],
      'Handle dành riêng',
      'Danh sách handle dành riêng của nền tảng.',
      ['community'],
    ),
    'community.profile.displayNameMaxLength': config(
      z.int().min(1).max(100),
      64,
      'Độ dài tên hiển thị',
      'Số ký tự tối đa của tên hiển thị.',
      ['community'],
      { unit: 'ký tự' },
    ),
    'community.profile.bioMaxLength': config(
      z.int().min(0).max(1000),
      300,
      'Độ dài giới thiệu',
      'Số ký tự tối đa của phần giới thiệu.',
      ['community'],
      { unit: 'ký tự' },
    ),
    'community.account.maxManagers': config(
      z.int().min(1).max(100),
      20,
      'Số người quản lý tối đa mỗi trang',
      'Giới hạn tổng số người quản lý, tính cả chủ trang.',
      ['community'],
    ),
  },
);
