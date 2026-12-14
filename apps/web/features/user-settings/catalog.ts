// Nhãn hiển thị cho các khoá cài đặt cá nhân. Giá trị mặc định nằm ở registry
// (admin sửa được); ở đây chỉ có chữ cho người dùng. Khoá máy chủ chưa có
// trong `effective` thì không hiện.

export type ChoiceField = {
  kind: 'choice';
  key: string;
  label: string;
  hint?: string;
  options: { value: string; label: string }[];
};
export type SwitchField = {
  kind: 'switch';
  key: string;
  label: string;
  hint?: string;
};
export type HoursField = {
  kind: 'hours';
  key: string;
  label: string;
  hint?: string;
};
export type PreferenceField = ChoiceField | SwitchField | HoursField;
export type PreferenceSection = {
  title: string;
  hint?: string;
  fields: PreferenceField[];
};
export type PreferencePage = {
  title: string;
  intro: string;
  sections: PreferenceSection[];
};

export const notificationPage: PreferencePage = {
  title: 'Thông báo',
  intro:
    'Thông báo trong app luôn bật. Ở đây bạn chọn thêm email và giờ yên lặng.',
  sections: [
    {
      title: 'Email',
      hint: 'Thư gửi tới email đã xác minh của bạn, thư nào cũng có nút huỷ nhận.',
      fields: [
        {
          kind: 'switch',
          key: 'notification.email.comment',
          label: 'Bình luận mới ở bài của bạn',
        },
        {
          kind: 'switch',
          key: 'notification.email.mention',
          label: 'Khi có người nhắc đến bạn',
        },
      ],
    },
    {
      title: 'Giờ yên lặng',
      fields: [
        {
          kind: 'hours',
          key: 'notification.quietHours',
          label: 'Không gửi thông báo đẩy trong khoảng',
          hint: 'Tính theo giờ Việt Nam. Thông báo vẫn nằm trong app để bạn xem sau.',
        },
      ],
    },
  ],
};

export const privacyPage: PreferencePage = {
  title: 'Quyền riêng tư',
  intro: 'Chọn ai được xem trang của bạn và ai được nhắc tên bạn.',
  sections: [
    {
      title: 'Trang cá nhân',
      fields: [
        {
          kind: 'choice',
          key: 'privacy.profileVisibility',
          label: 'Ai xem được trang cá nhân',
          options: [
            { value: 'public', label: 'Mọi người, kể cả khách có link' },
            { value: 'school', label: 'Học sinh cùng trường' },
            { value: 'followers', label: 'Chỉ người theo dõi bạn' },
          ],
        },
        {
          kind: 'choice',
          key: 'privacy.socialLinksVisibility',
          label: 'Ai thấy liên kết mạng xã hội',
          hint: 'Từng liên kết vẫn có thể ẩn riêng trong Sửa hồ sơ.',
          options: [
            { value: 'public', label: 'Mọi người' },
            { value: 'signed_in', label: 'Người đã đăng nhập' },
            { value: 'self', label: 'Chỉ mình tôi' },
          ],
        },
      ],
    },
    {
      title: 'Tương tác',
      fields: [
        {
          kind: 'choice',
          key: 'privacy.allowMentions',
          label: 'Ai được nhắc tên bạn (@)',
          hint: 'Người bạn đã chặn không bao giờ nhắc được bạn.',
          options: [
            { value: 'everyone', label: 'Mọi người cùng trường' },
            { value: 'mutuals', label: 'Người theo dõi qua lại với bạn' },
            { value: 'friends', label: 'Bạn bè' },
            { value: 'off', label: 'Không ai' },
          ],
        },
      ],
    },
  ],
};

export type QuietHours = { start: number; end: number };

const hour = (value: unknown) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 23;

/** Giờ yên lặng hợp lệ hay không; dạng lạ thì không hiện ô chọn. */
export function asQuietHours(value: unknown): QuietHours | null {
  if (!value || typeof value !== 'object') return null;
  const { start, end } = value as Record<string, unknown>;
  return hour(start) && hour(end)
    ? { start: start as number, end: end as number }
    : null;
}

/** Field chỉ hiện khi máy chủ có khoá và giá trị đúng dạng. */
export function fieldValue(
  field: PreferenceField,
  effective: Record<string, unknown>,
) {
  if (!Object.hasOwn(effective, field.key)) return undefined;
  const value = effective[field.key];
  if (field.kind === 'switch')
    return typeof value === 'boolean' ? value : undefined;
  if (field.kind === 'hours') return asQuietHours(value) ?? undefined;
  return typeof value === 'string' &&
    field.options.some((option) => option.value === value)
    ? value
    : undefined;
}
