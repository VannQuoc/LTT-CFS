import type { Metadata } from 'next';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { RegisterForm } from '@/features/auth/components/register-form';
import { ProgressLink } from '@/shared/ui/progress-link';

export const metadata: Metadata = { title: 'Đăng ký' };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Tạo tài khoản"
      footer={
        <>
          Đã có tài khoản?{' '}
          <ProgressLink
            href="/login"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Đăng nhập
          </ProgressLink>
        </>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
