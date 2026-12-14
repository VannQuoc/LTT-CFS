import type { RegistryItem } from '../api/settings-client';

/**
 * Cách xếp registry thành cây trên giao diện: nhóm lớn → mục (section của
 * registry) → nhóm con (đoạn giữa của tên khoá). Chỉ là chữ hiển thị và thứ tự;
 * mọi giá trị, khoảng hợp lệ, nhãn khoá vẫn đến từ registry ở service settings.
 * Khi registry gửi kèm `group`/`groupLabel` hoặc `category`, giá trị từ server
 * được ưu tiên. Mục chưa có trong bảng này rơi vào nhóm "Khác" nên khoá mới
 * vẫn hiện ra mà không cần sửa web.
 */
export const categories = [
  {
    id: 'account',
    label: 'Tài khoản và bảo mật',
    hint: 'Đăng nhập, mật khẩu, MFA, phiên, xoá và xuất dữ liệu',
    sections: ['auth', 'identity', 'privacy'],
  },
  {
    id: 'content',
    label: 'Nội dung và hiển thị',
    hint: 'Bài viết, confession, bảng tin, ảnh, giao diện, trang cho khách',
    sections: ['content', 'confession', 'feed', 'media', 'display', 'web'],
  },
  {
    id: 'community',
    label: 'Cộng đồng và học đường',
    hint: 'Hồ sơ, nhóm, role, quan hệ, Campus, phát hành dần',
    sections: ['community', 'profile', 'group', 'campus', 'release'],
  },
  {
    id: 'safety',
    label: 'An toàn và kiểm duyệt',
    hint: 'Ảnh nhạy cảm, bộ quét, báo cáo, hàng chờ, kháng nghị',
    sections: ['safety', 'moderation'],
  },
  {
    id: 'messaging',
    label: 'Thông báo và liên lạc',
    hint: 'Thông báo, push, email, tin nhắn, realtime',
    sections: ['notification', 'email', 'messaging', 'realtime'],
  },
  {
    id: 'system',
    label: 'Vận hành và giới hạn',
    hint: 'Chế độ khẩn cấp, giới hạn tần suất, lưu giữ dữ liệu',
    sections: ['ops', 'ratelimit', 'retention'],
  },
] as const;

export type CategoryId = (typeof categories)[number]['id'] | 'other';
export const otherCategory = {
  id: 'other' as const,
  label: 'Khác',
  hint: 'Các mục mới chưa xếp nhóm',
  sections: [] as readonly string[],
};

/**
 * T16a gửi `category` là mục của registry (ví dụ `email`), nên vẫn tra theo
 * bảng nhóm lớn; nếu server gửi thẳng mã nhóm lớn thì dùng luôn.
 */
export function categoryOf(item: Pick<RegistryItem, 'section' | 'category'>) {
  if (item.category && categories.some(({ id }) => id === item.category))
    return item.category as CategoryId;
  const section = item.category ?? item.section;
  return (
    categories.find(({ sections }) =>
      (sections as readonly string[]).includes(section),
    )?.id ??
    categories.find(({ sections }) =>
      (sections as readonly string[]).includes(item.section),
    )?.id ??
    'other'
  );
}

export function findCategory(id: string) {
  return id === 'other'
    ? otherCategory
    : categories.find((category) => category.id === id);
}

/** Nhãn nhóm con theo `mục.đoạn`; đoạn rỗng là các khoá nằm thẳng dưới mục. */
const groupLabels: Record<string, string> = {
  '': 'Chung',
  maintenance: 'Bảo trì',
  google: 'Đăng nhập Google',
  mfa: 'Xác thực hai lớp',
  otp: 'Mã OTP qua email',
  hash: 'Băm mật khẩu',
  passwordPolicy: 'Chính sách mật khẩu',
  throttle: 'Chống dò mật khẩu',
  turnstile: 'Turnstile',
  session: 'Phiên đăng nhập',
  passwordReset: 'Đặt lại mật khẩu',
  export: 'Xuất dữ liệu',
  erasure: 'Xoá tài khoản',
  crawl: 'Thu thập tin',
  review: 'Đánh giá',
  jobs: 'Tác vụ định kỳ',
  api: 'Giới hạn API',
  permissions: 'Bộ nhớ đệm quyền',
  handle: 'Handle',
  profile: 'Hồ sơ',
  account: 'Trang và người quản lý',
  join: 'Tham gia nhóm',
  invite: 'Mã mời',
  group: 'Nhóm',
  role: 'Role',
  space: 'Không gian',
  tag: 'Tag',
  moderation: 'Kiểm duyệt',
  member: 'Thành viên',
  audit: 'Nhật ký',
  follow: 'Theo dõi',
  friend: 'Bạn bè',
  block: 'Chặn',
  mute: 'Tắt tiếng',
  relation: 'Tra cứu quan hệ',
  cleanup: 'Dọn dẹp',
  mention: 'Nhắc tên',
  post: 'Bài viết',
  comment: 'Bình luận',
  confession: 'Confession',
  reaction: 'Cảm xúc',
  appearance: 'Giao diện',
  upload: 'Tải lên',
  worker: 'Xử lý ảnh',
  scanner: 'Bộ quét ảnh',
  message: 'Tin nhắn',
  viewOnce: 'Ảnh xem một lần',
  retention: 'Lưu giữ',
  queue: 'Hàng chờ',
  report: 'Báo cáo',
  push: 'Thông báo đẩy',
  gateway: 'Gateway',
  overload: 'Quá tải',
  settings: 'Cài đặt',
  presence: 'Trạng thái online',
  posts: 'Bài trong nhóm',
  teachers: 'Thầy cô',
  places: 'Quán và bản đồ',
  saved: 'Mục đã lưu',
  restricted: 'Ảnh bị hạn chế',
  sensitive: 'Ảnh nhạy cảm',
  socialLinks: 'Liên kết mạng xã hội',
  guest: 'Khách',
};

export function groupOf(item: Pick<RegistryItem, 'key' | 'group'>) {
  if (item.group !== undefined) return item.group;
  const parts = item.key.split('.');
  return parts.length > 2 ? parts[1]! : '';
}

export function groupLabelOf(
  item: Pick<RegistryItem, 'key' | 'group' | 'groupLabel'>,
) {
  return item.groupLabel ?? groupLabels[groupOf(item)] ?? 'Khác';
}

/** Nhãn tiếng Việt cho giá trị liệt kê và tên trường trong giá trị dạng đối tượng. */
export const valueLabels: Record<string, string> = {
  log: 'Chỉ ghi log',
  resend: 'Resend',
  everyone: 'Mọi người',
  friends: 'Chỉ bạn bè',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
  facebook: 'Facebook',
  instagram: 'Instagram',
  threads: 'Threads',
  tiktok: 'TikTok',
  locket: 'Locket',
  zalo: 'Zalo',
  telegram: 'Telegram',
  x: 'X (Twitter)',
  youtube: 'YouTube',
  discord: 'Discord',
  github: 'GitHub',
  spotify: 'Spotify',
  website: 'Website riêng',
};

export const fieldLabels: Record<string, string> = {
  maxRequests: 'Số yêu cầu tối đa',
  windowSeconds: 'Trong khoảng (giây)',
  periodSeconds: 'Chu kỳ mã (giây)',
  digits: 'Số chữ số',
  windowSteps: 'Số bước lệch cho phép',
  min: 'Thấp nhất',
  max: 'Cao nhất',
  roundMinutes: 'Làm tròn thời gian (phút)',
  maxDelayMinutes: 'Trễ tối đa (phút)',
  page: 'Số mục mỗi trang',
  text: 'Độ dài chữ',
  name: 'Độ dài tên',
  photos: 'Số ảnh',
  polygonPoints: 'Số điểm vùng',
  radiusMeters: 'Bán kính (mét)',
  importRows: 'Số dòng nhập',
  start: 'Bắt đầu (giờ)',
  end: 'Kết thúc (giờ)',
  id: 'Mã',
  title: 'Tiêu đề',
  description: 'Mô tả',
  order: 'Thứ tự',
  active: 'Đang dùng',
};

export const scopeLabels = {
  platform: 'Hệ thống',
  school: 'Trường',
  group: 'Nhóm',
  user: 'Người dùng',
  default: 'Mặc định',
  environment: 'Môi trường',
  requirement: 'Thiếu điều kiện',
} as const;

/** Tên service đọc khoá, để admin biết thay đổi ảnh hưởng tới đâu. */
export const serviceLabels: Record<string, string> = {
  gateway: 'Gateway',
  identity: 'Tài khoản',
  community: 'Cộng đồng',
  content: 'Nội dung',
  media: 'Media',
  moderation: 'Kiểm duyệt',
  notification: 'Thông báo',
  campus: 'Campus',
  settings: 'Cài đặt',
  realtime: 'Realtime',
  messaging: 'Tin nhắn',
  web: 'Web',
  'service-kit': 'Mọi service',
};

/** Công tắc khẩn cấp: mọi công tắc của mục Vận hành, đặt riêng ở đầu trang. */
export function isEmergency(item: Pick<RegistryItem, 'section' | 'layer'>) {
  return item.section === 'ops' && item.layer === 'feature';
}

export type SettingGroup = {
  id: string;
  label: string;
  items: RegistryItem[];
};
export type SettingSection = {
  id: string;
  label: string;
  groups: SettingGroup[];
  count: number;
};

/** Xếp danh sách phẳng của registry thành mục → nhóm con, công tắc đứng trước. */
export function buildSections(items: readonly RegistryItem[]) {
  const sections = new Map<string, SettingSection>();
  for (const item of items) {
    let section = sections.get(item.section);
    if (!section) {
      section = {
        id: item.section,
        label: item.sectionLabel,
        groups: [],
        count: 0,
      };
      sections.set(item.section, section);
    }
    const groupId = groupOf(item);
    let group = section.groups.find(({ id }) => id === groupId);
    if (!group) {
      group = { id: groupId, label: groupLabelOf(item), items: [] };
      section.groups.push(group);
    }
    group.items.push(item);
    section.count += 1;
  }
  for (const section of sections.values()) {
    section.groups.sort((a, b) =>
      a.id === '' ? -1 : b.id === '' ? 1 : a.label.localeCompare(b.label, 'vi'),
    );
    for (const group of section.groups)
      group.items.sort(
        (a, b) =>
          Number(a.layer === 'config') - Number(b.layer === 'config') ||
          a.label.localeCompare(b.label, 'vi'),
      );
  }
  return [...sections.values()];
}

export function sectionsOfCategory(
  items: readonly RegistryItem[],
  category: CategoryId,
) {
  const order: readonly string[] = findCategory(category)?.sections ?? [];
  return buildSections(
    items.filter((item) => categoryOf(item) === category),
  ).sort((a, b) => {
    const left = order.indexOf(a.id);
    const right = order.indexOf(b.id);
    return (
      (left < 0 ? 99 : left) - (right < 0 ? 99 : right) ||
      a.label.localeCompare(b.label, 'vi')
    );
  });
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase();

/** Tìm theo nhãn, mô tả, tên khoá; không phân biệt dấu tiếng Việt. */
export function matchesQuery(item: RegistryItem, query: string) {
  const words = fold(query).split(/\s+/u).filter(Boolean);
  if (!words.length) return true;
  const haystack = fold(
    [
      item.label,
      item.description,
      item.key,
      item.sectionLabel,
      groupLabelOf(item),
    ].join(' '),
  );
  return words.every((word) => haystack.includes(word));
}
