import type { Metadata } from 'next';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { ForgotPasswordForm } from '@/features/auth/components/password-reset';

export const metadata: Metadata = { title: 'Quên mật khẩu' };

export default function Page() {
  return (
    <AuthShell mode="forgot">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
