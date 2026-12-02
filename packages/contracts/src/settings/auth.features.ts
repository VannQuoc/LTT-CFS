import { defineFeatureSection, toggle } from './registry.js';

export const authFeatures = defineFeatureSection(
  'auth',
  'Tài khoản và đăng nhập',
  {
    'auth.google': toggle(
      true,
      'Đăng nhập Google',
      'Cho đăng nhập bằng tài khoản Google.',
      ['platform', 'school'],
      ['identity', 'web'],
    ),
    'auth.emailOtp': toggle(
      true,
      'Xác minh email bằng OTP',
      'Bật bước kiểm tra mã xác minh email.',
      ['platform', 'school'],
      ['identity'],
    ),
    'auth.registration': toggle(
      true,
      'Cho phép đăng ký',
      'Cho tạo tài khoản mới.',
      ['platform', 'school'],
      ['identity'],
      { risk: 'high', failClosedValue: false, maxStaleSeconds: 60 },
    ),
    'auth.mfa.requiredForStaff': toggle(
      true,
      'Xác thực hai bước cho quản trị',
      'Yêu cầu quản trị và mod xác thực hai bước.',
      ['platform'],
      ['identity'],
      {
        risk: 'high',
        recommended: true,
        failClosedValue: true,
        maxStaleSeconds: 60,
      },
    ),
  },
);
