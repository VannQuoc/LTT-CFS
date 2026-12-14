import type {
  Membership,
  PostAudience,
  PostExpiry,
} from '@/shared/api/p1-client';

export type Kind = 'confession' | 'post';
export type AudienceIcon = 'public' | 'school' | 'followers' | 'group';
export type AudienceChoice = {
  id: string;
  label: string;
  hint: string;
  icon: AudienceIcon;
  /** `undefined` là công khai: server dùng phạm vi mặc định. */
  audience: PostAudience | undefined;
};

const groupKinds: Record<Membership['type'], string> = {
  school: 'Trường',
  grade: 'Khối',
  class: 'Lớp',
  club: 'Câu lạc bộ',
  custom: 'Nhóm',
};

/**
 * Nơi được đăng tới. Có danh sách trường và nhóm của tôi (T13d) thì chỉ hiện nơi
 * mình có quyền: confession cần quyền đăng ẩn danh, bài viết cần quyền đăng. Khi
 * chưa tải được danh sách, dùng trường trong hồ sơ như trước.
 */
export function audienceChoices(
  kind: Kind,
  memberships: Membership[] | null,
  profileSchoolId: string | null,
): AudienceChoice[] {
  const confession = kind === 'confession';
  const choices: AudienceChoice[] = [
    {
      id: 'public',
      label: confession ? 'Công khai' : 'Mọi người',
      hint: 'Ai đã đăng nhập cũng đọc được',
      icon: 'public',
      audience: undefined,
    },
  ];
  if (memberships === null) {
    if (profileSchoolId)
      choices.push({
        id: 'school:' + profileSchoolId,
        label: 'Trong trường',
        hint: 'Chỉ thành viên trường của bạn',
        icon: 'school',
        audience: { kind: 'school', schoolId: profileSchoolId },
      });
  } else {
    for (const group of memberships) {
      if (!(confession ? group.canPostAnonymously : group.canPost)) continue;
      choices.push(
        group.type === 'school'
          ? {
              id: 'school:' + group.id,
              label: 'Trong trường',
              hint: group.name + ' · chỉ thành viên trường',
              icon: 'school',
              audience: { kind: 'school', schoolId: group.id },
            }
          : {
              id: 'group:' + group.id,
              label: group.name,
              hint: groupKinds[group.type] + ' · chỉ thành viên nhóm',
              icon: 'group',
              audience: { kind: 'group-members', groupId: group.id },
            },
      );
    }
  }
  if (!confession)
    choices.push({
      id: 'followers',
      label: 'Người theo dõi',
      hint: 'Chỉ người đang theo dõi bạn',
      icon: 'followers',
      audience: { kind: 'followers' },
    });
  return choices;
}

/**
 * Mức tự xoá của bài (T30). Số giờ thật của từng mức do registry quy định
 * (`content.*`), nhãn chỉ gọi tên mức theo mặc định.
 */
export const expiryChoices: { id: PostExpiry | null; label: string }[] = [
  { id: null, label: 'Không' },
  { id: 'hour', label: '1 giờ' },
  { id: 'day', label: '1 ngày' },
  { id: 'three_days', label: '3 ngày' },
  { id: 'week', label: '1 tuần' },
];
