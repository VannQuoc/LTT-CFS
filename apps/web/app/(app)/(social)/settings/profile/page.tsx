import type { Metadata } from 'next';
import { AcademicSettings, ProfileForm } from '@/features/profile';
import { BackBar } from '@/shared/ui/back-bar';

export const metadata: Metadata = { title: 'Sửa hồ sơ' };

export default function ProfileSettingsPage() {
  return (
    <main className="page" aria-labelledby="profile-settings-title">
      <BackBar id="profile-settings-title" kicker="Tôi" title="Sửa hồ sơ" />
      <ProfileForm />
      <AcademicSettings />
    </main>
  );
}
