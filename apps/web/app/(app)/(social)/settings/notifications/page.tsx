import type { Metadata } from 'next';
import { PreferencePageView } from '@/features/user-settings';

export const metadata: Metadata = { title: 'Cài đặt thông báo' };

export default function NotificationSettingsPage() {
  return <PreferencePageView group="notifications" />;
}
