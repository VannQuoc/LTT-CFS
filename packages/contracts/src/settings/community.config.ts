import { z } from 'zod';
import {
  defaultGroupRolePresets,
  groupRolePresets,
} from './group-role-presets.js';
import { handle } from '../community-wire.js';
import { groupDiscoverability, groupJoinPolicy } from '../search-wire.js';
import { config, defineConfigSection } from './registry.js';

export const communityConfig = defineConfigSection(
  'community',
  'Tài khoản và hồ sơ',
  {
    'community.academic.yearStart': config(
      z
        .strictObject({
          month: z.int().min(1).max(12),
          day: z.int().min(1).max(31),
        })
        .refine(
          (value) =>
            value.day <= new Date(Date.UTC(2000, value.month, 0)).getUTCDate(),
          'Ngày không hợp lệ trong tháng.',
        ),
      { month: 9, day: 1 },
      'Ranh giới năm học',
      'Tháng và ngày bắt đầu năm học để tính khoá khi chọn khối.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.academic.cohortBaseYear': config(
      z.int().min(1900).max(2100),
      1968,
      'Năm gốc tính khoá',
      'Khoá bằng năm tốt nghiệp trừ năm gốc.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.academic.graduatingGrade': config(
      z.int().min(10).max(12),
      12,
      'Khối tốt nghiệp',
      'Khối cuối cấp dùng khi suy ra năm tốt nghiệp.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.academic.joinPolicy': config(
      z.enum(['automatic', 'approval']),
      'approval',
      'Duyệt lựa chọn lớp',
      'Tự vào lớp hoặc gửi yêu cầu cho người kiểm duyệt lớp. Tư cách thành viên trường vẫn bắt buộc.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.academic.classListLimit': config(
      z.int().min(1).max(500),
      100,
      'Số lớp mỗi trang',
      'Giới hạn danh sách lớp công khai phục vụ đăng ký.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.academic.gradePrefixes': config(
      z.strictObject({
        '10': z.array(z.string().min(1).max(30)).min(1).max(10),
        '11': z.array(z.string().min(1).max(30)).min(1).max(10),
        '12': z.array(z.string().min(1).max(30)).min(1).max(10),
      }),
      { '10': ['10'], '11': ['11'], '12': ['12'] },
      'Tiền tố tên lớp theo khối',
      'Xác định khối lớp từ đầu tên lớp hiện có.',
      ['community'],
      { scopes: ['platform', 'school'] },
    ),
    'community.group.defaultDiscoverability': config(
      groupDiscoverability,
      'hidden',
      'Khả năng tìm thấy mặc định',
      'Mặc định cho nhóm mới. Người quản lý nhóm có thể đổi.',
      ['community'],
    ),
    'community.group.defaultJoinPolicy': config(
      groupJoinPolicy,
      'request_approval',
      'Cách tham gia nhóm mặc định',
      'Mặc định cho nhóm mới. Đơn xin vào dùng luồng duyệt thành viên.',
      ['community'],
    ),
    'community.search.maxCandidates': config(
      z.int().min(100).max(500),
      100,
      'Giới hạn xét tài khoản tìm kiếm',
      'Số tài khoản so khớp tối đa được kiểm tra quyền riêng tư cho mỗi lượt tìm.',
      ['community'],
    ),
    'community.permissions.gatewayTtlMs': config(
      z.int().min(1).max(5000),
      5000,
      'Thời gian lưu quyền tại Gateway (ms)',
      'Thời gian tối đa Gateway giữ kết quả quyền trong bộ nhớ.',
      ['gateway'],
      { unit: 'ms' },
    ),
    'community.permissions.gatewayRefreshAttempts': config(
      z.int().min(1).max(10),
      2,
      'Số lần tra quyền lại',
      'Số lượt lấy quyền khi quyền thay đổi giữa hai lần đọc.',
      ['gateway'],
    ),
    'community.permissions.gatewayMaxEntries': config(
      z.int().min(1).max(100000),
      10000,
      'Số kết quả quyền giữ tại Gateway',
      'Giới hạn số kết quả giữ trong bộ nhớ cho mỗi loại quyền tài khoản và không gian.',
      ['gateway'],
    ),
    'community.handle.creationAttempts': config(
      z.int().min(1).max(20),
      5,
      'Số lần cấp handle mới',
      'Số lần sinh handle khi gặp tên được dùng hoặc giữ chỗ.',
      ['community'],
    ),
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
    'community.group.spaceNames': config(
      z.strictObject({
        public: z.string().trim().min(1).max(100),
        members: z.string().trim().min(1).max(100),
        announcements: z.string().trim().min(1).max(100),
      }),
      {
        public: 'Công khai',
        members: 'Thành viên',
        announcements: 'Thông báo',
      },
      'Tên không gian ban đầu',
      'Tên ba không gian bắt buộc tạo cho mỗi nhóm mới.',
      ['community'],
    ),
    'community.group.rolePresets': config(
      groupRolePresets,
      defaultGroupRolePresets,
      'Mẫu vai trò nhóm mới',
      'Tên, thứ tự, quyền và quyền ghi thông báo của từng vai theo loại nhóm. Vai mặc định phải đứng đầu.',
      ['community'],
      { risk: 'high' },
    ),
    'community.role.maxPerGroup': config(
      z.int().min(1).max(250),
      100,
      'Số role tối đa mỗi nhóm',
      'Số role tối đa mỗi nhóm.',
      ['community'],
    ),
    'community.space.maxPerGroup': config(
      z.int().min(3).max(100),
      30,
      'Số không gian tối đa mỗi nhóm',
      'Số không gian tối đa mỗi nhóm.',
      ['community'],
    ),
    'community.tag.maxPerGroup': config(
      z.int().min(1).max(500),
      200,
      'Số tag tối đa mỗi nhóm',
      'Số tag tối đa mỗi nhóm.',
      ['community'],
    ),
    'community.tag.maxPerMember': config(
      z.int().min(1).max(50),
      20,
      'Số tag tối đa mỗi thành viên',
      'Số tag tối đa mỗi thành viên.',
      ['community'],
    ),
    'community.moderation.maxTimeoutMinutes': config(
      z.int().min(1).max(40320),
      40320,
      'Số phút hạn chế tương tác tối đa',
      'Số phút hạn chế tương tác tối đa.',
      ['community'],
    ),
    'community.member.pageSize': config(
      z.int().min(1).max(100),
      50,
      'Số thành viên hoặc lượt cấm mặc định mỗi trang',
      'Số thành viên hoặc lượt cấm mặc định mỗi trang.',
      ['community'],
    ),
    'community.audit.pageSize': config(
      z.int().min(1).max(100),
      50,
      'Số mục nhật ký mặc định mỗi trang',
      'Số mục nhật ký mặc định mỗi trang.',
      ['community'],
    ),
    'community.follow.maxFollowing': config(
      z.int().min(1).max(20000),
      5000,
      'Lượt theo dõi tối đa',
      'Tính cả lượt theo dõi đang chờ.',
      ['community'],
    ),
    'community.friend.max': config(
      z.int().min(1).max(20000),
      5000,
      'Bạn bè tối đa',
      'Giới hạn số bạn bè của mỗi người.',
      ['community'],
    ),
    'community.block.max': config(
      z.int().min(1).max(50000),
      10000,
      'Lượt chặn tối đa',
      'Giới hạn số người mỗi tài khoản có thể chặn.',
      ['community'],
    ),
    'community.mute.max': config(
      z.int().min(1).max(50000),
      10000,
      'Lượt tắt tiếng tối đa',
      'Giới hạn số tài khoản mỗi người có thể tắt tiếng.',
      ['community'],
    ),
    'community.relation.pageSize': config(
      z.int().min(1).max(100),
      30,
      'Kích thước trang quan hệ',
      'Áp dụng khi không truyền giới hạn phân trang.',
      ['community'],
    ),
    'community.relation.maxBatch': config(
      z.int().min(1).max(100),
      50,
      'Số tài khoản tối đa mỗi lượt tra quan hệ',
      'Giới hạn kích thước của danh sách tài khoản gửi lên.',
      ['community'],
    ),
  },
);

export const communityRolePresetConstraint = {
  id: 'community.group.rolePresetCapacity',
  schema: z
    .strictObject({
      'community.group.rolePresets': groupRolePresets,
      'community.role.maxPerGroup':
        communityConfig.entries['community.role.maxPerGroup'].schema,
    })
    .refine((values) =>
      Object.values(values['community.group.rolePresets']).every(
        (roles) => roles.length <= values['community.role.maxPerGroup'],
      ),
    ),
};
