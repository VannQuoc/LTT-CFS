import type { ReactNode } from 'react';
import { useLocalFixtures } from '@/shared/config/env';
import { ProgressLink } from '@/shared/ui/progress-link';

const copy = {
  login: { title: 'Chào mừng trở lại', lead: 'Đăng nhập để vào trường mình.' },
  register: {
    title: 'Vào trường mình',
    lead: 'Tạo tài khoản cho học sinh và cựu học sinh Lý Tự Trọng.',
  },
  forgot: {
    title: 'Quên mật khẩu',
    lead: 'Nhập email đã đăng ký, mình gửi liên kết đặt lại mật khẩu cho bạn.',
  },
  reset: {
    title: 'Đặt mật khẩu mới',
    lead: 'Chọn mật khẩu mới cho tài khoản của bạn.',
  },
} as const;

/**
 * Khung đăng nhập và đăng ký theo bản mẫu `cfs` (màn `auth`): một thẻ giữa màn,
 * dấu LTT, công tắc hai mục chuyển giữa đăng nhập và đăng ký.
 */
export function AuthShell({
  mode,
  children,
  footer,
}: {
  mode: keyof typeof copy;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="auth-layout">
      <section className="auth-panel" aria-labelledby="auth-title">
        <ProgressLink href="/" className="auth-mark" aria-label="Trang chủ">
          LTT
        </ProgressLink>
        <h1 id="auth-title">{copy[mode].title}</h1>
        <p className="auth-lead">{copy[mode].lead}</p>
        {(mode === 'login' || mode === 'register') && (
          <nav className="auth-switch" aria-label="Chọn đăng nhập hoặc đăng ký">
            <ProgressLink
              href="/login"
              aria-current={mode === 'login' ? 'page' : undefined}
            >
              Đăng nhập
            </ProgressLink>
            <ProgressLink
              href="/register"
              aria-current={mode === 'register' ? 'page' : undefined}
            >
              Đăng ký
            </ProgressLink>
          </nav>
        )}
        {useLocalFixtures && (
          <p className="fixture-banner">
            Dữ liệu thử. Dùng ban@example.test hoặc admin@example.test với mật
            khẩu thử hợp lệ.
          </p>
        )}
        {children}
        {footer && <footer className="auth-footer">{footer}</footer>}
      </section>
    </main>
  );
}

/** Thông báo trong form: lỗi đọc ngay, thành công thì đọc lịch sự. */
export function FormNotice({
  tone,
  children,
}: {
  tone: 'error' | 'success';
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={
        tone === 'error'
          ? 'rounded-sm border border-danger px-3 py-2 text-[length:var(--text-15)] text-danger'
          : 'rounded-sm border border-success px-3 py-2 text-[length:var(--text-15)] text-success'
      }
    >
      {children}
    </p>
  );
}
