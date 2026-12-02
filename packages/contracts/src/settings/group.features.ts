import { defineFeatureSection, toggle } from './registry.js';

export const groupFeatures = defineFeatureSection('group', 'Nhóm', {
  'group.posts.preApproval': toggle(
    false,
    'Duyệt bài trước khi hiện',
    'Đưa bài nhóm vào hàng đợi trước khi hiện.',
    ['group'],
    ['content'],
  ),
  'group.join.requireApproval': toggle(
    true,
    'Duyệt thành viên mới',
    'Yêu cầu duyệt đơn xin tham gia nhóm.',
    ['school', 'group'],
    ['community'],
    {
      groupDefaults: {
        class: true,
        club: true,
        independent: false,
        school: true,
      },
    },
  ),
  'group.join.inviteLinks': toggle(
    true,
    'Cho dùng mã hoặc link mời',
    'Cho thành viên có quyền tạo mã hoặc link mời.',
    ['school', 'group'],
    ['community'],
  ),
  'group.join.schoolOnly': toggle(
    true,
    'Chỉ thành viên trong trường',
    'Chỉ thành viên thuộc trường mới được tham gia.',
    ['school', 'group'],
    ['community'],
    {
      groupDefaults: {
        class: true,
        grade: true,
        club: true,
        interschool: false,
      },
      risk: 'high',
      failClosedValue: true,
      maxStaleSeconds: 60,
    },
  ),
  'group.posts.anonymous': toggle(
    false,
    'Cho đăng ẩn danh',
    'Cho thành viên đăng bài ẩn danh trong nhóm.',
    ['school', 'group'],
    ['content'],
  ),
});
