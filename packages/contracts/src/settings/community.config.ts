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
    'community.join.rejectionLimit': config(
      z.int().min(1).max(20),
      3,
      'Số lần bị từ chối trước khi phải chờ',
      'Số lần từ chối trong khoảng thời gian chờ.',
      ['community'],
    ),
    'community.join.cooldownDays': config(
      z.int().min(1).max(90),
      7,
      'Số ngày chờ sau khi bị từ chối nhiều lần',
      'Khoảng thời gian dùng để đếm các lần từ chối.',
      ['community'],
    ),
    'community.invite.defaultHours': config(
      z.int().min(1).max(720),
      168,
      'Số giờ hiệu lực mặc định của mã mời',
      'Áp dụng khi người tạo để trống thời hạn.',
      ['community'],
    ),
    'community.invite.maxHours': config(
      z.int().min(1).max(8760),
      720,
      'Số giờ hiệu lực tối đa của mã mời',
      'Giới hạn thời hạn người tạo có thể đặt.',
      ['community'],
    ),
    'community.invite.maxUses': config(
      z.int().min(1).max(10000),
      1000,
      'Số lượt dùng tối đa của mã mời',
      'Dùng làm mặc định và giới hạn khi tạo mã.',
      ['community'],
    ),
    'community.group.pageSize': config(
      z.int().min(1).max(100),
      20,
      'Số đơn tham gia mặc định mỗi trang',
      'Áp dụng khi không truyền giới hạn phân trang.',
      ['community'],
    ),
  },
);
