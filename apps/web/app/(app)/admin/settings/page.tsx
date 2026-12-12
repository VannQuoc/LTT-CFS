import type { Metadata } from 'next';
import { SettingsIndex } from '@/features/admin/settings/settings-views';

export const metadata: Metadata = { title: 'Cài đặt hệ thống' };

export default function PlatformSettingsPage() {
  return (
    <SettingsIndex description="Mọi thông số và công tắc của hệ thống, dựng từ registry. Sửa nhiều chỗ rồi lưu một lần; trước khi lưu luôn có bảng so sánh." />
  );
}
