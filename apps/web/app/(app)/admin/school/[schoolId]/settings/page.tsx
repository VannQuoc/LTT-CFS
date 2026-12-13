import type { Metadata } from 'next';
import { SettingsIndex } from '@/features/admin/settings/settings-views';

export const metadata: Metadata = { title: 'Cài đặt trường' };

export default function SchoolSettingsPage() {
  return (
    <SettingsIndex description="Cài đặt áp dụng riêng cho trường này. Ô nào chưa chỉnh thì dùng giá trị của hệ thống; khoá một cài đặt để nhóm và học sinh không đổi được." />
  );
}
