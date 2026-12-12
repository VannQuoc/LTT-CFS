import type { Metadata } from 'next';
import { ProfileForm } from '@/features/profile';

export const metadata: Metadata = { title: 'Sửa hồ sơ' };

export default function ProfileSettingsPage() {
  return (
    <main className="page" aria-labelledby="profile-settings-title">
      <div className="page-bar">
        <h1 id="profile-settings-title" className="page-title">
          Sửa hồ sơ
        </h1>
      </div>
      <ProfileForm />
    </main>
  );
}
