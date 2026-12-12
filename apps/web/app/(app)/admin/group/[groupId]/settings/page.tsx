import type { Metadata } from 'next';
import { SettingsIndex } from '@/features/admin/settings/settings-views';

export const metadata: Metadata = { title: 'Cài đặt nhóm' };

export default function GroupSettingsPage() {
  return (
    <SettingsIndex description="Cài đặt riêng của nhóm này. Ô nào chưa chỉnh thì dùng giá trị của trường hoặc hệ thống; ô bị cấp trên khoá thì không đổi được." />
  );
}
