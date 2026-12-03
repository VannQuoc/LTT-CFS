import type { Metadata } from 'next';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { LoginForm } from '@/features/auth/components/login-form';
import { ProgressLink } from '@/shared/ui/progress-link';

export const metadata: Metadata = { title: 'Đăng nhập' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Đăng nhập"
      footer={
        <>
          Chưa có tài khoản?{' '}
          <ProgressLink
            href="/register"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Đăng ký
          </ProgressLink>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
