import type { Metadata } from 'next';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { ResetPasswordForm } from '@/features/auth/components/password-reset';

export const metadata: Metadata = { title: 'Đặt mật khẩu mới' };

export default function Page() {
  return (
    <AuthShell mode="reset">
      <ResetPasswordForm />
    </AuthShell>
  );
}
