import type { Metadata } from 'next';
import { PreferencePageView } from '@/features/user-settings';

export const metadata: Metadata = { title: 'Quyền riêng tư' };

export default function PrivacySettingsPage() {
  return <PreferencePageView group="privacy" />;
}
