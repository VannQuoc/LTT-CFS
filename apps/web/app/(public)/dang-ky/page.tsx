import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/features/auth/components/auth-shell';
import { RegisterForm } from '@/features/auth/components/register-form';

export const metadata: Metadata = { title: 'Đăng ký · LTT Confession' };

export default function RegisterPage() {
  return (
    <AuthShell
      title="Tạo tài khoản"
      footer={
        <>
          Đã có tài khoản?{' '}
          <Link
            href="/dang-nhap"
            className="font-medium text-accent-ink underline-offset-4 hover:underline"
          >
            Đăng nhập
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
