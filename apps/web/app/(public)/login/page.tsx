import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { LoginForm } from '@/features/auth/components/login-form';

export const metadata: Metadata = { title: 'Đăng nhập · LTT Confession' };

export default function LoginPage() {
  return (
    <AuthShell
      title="Đăng nhập"
      footer={
        <>
          Chưa có tài khoản?{' '}
          <Link
            href="/register"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Đăng ký
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
