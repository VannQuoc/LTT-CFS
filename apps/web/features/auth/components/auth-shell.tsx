import { ArrowLeftIcon, MaskHappyIcon } from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';
import { useLocalFixtures } from '@/shared/config/env';
import { ProgressLink } from '@/shared/ui/progress-link';
import { PublicHeader } from '@/shared/ui/public-header';

export function AuthShell({
  title,
  children,
  footer,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <>
      <PublicHeader />
      <main className="auth-layout">
        <aside className="auth-aside">
          <p className="school-name">THPT Lý Tự Trọng</p>
          <p className="auth-aside-title">
            Chuyện tụi mình
            <br />
            sau giờ tan học.
          </p>
          <p>
            <MaskHappyIcon size={24} aria-hidden="true" /> Bạn có thể gửi
            confession mà không hiện tên.
          </p>
        </aside>
        <section className="auth-panel" aria-labelledby="auth-title">
          <ProgressLink className="quiet-link auth-back" href="/">
            <ArrowLeftIcon size={16} aria-hidden="true" /> Trang chủ
          </ProgressLink>
          <h1 id="auth-title">{title}</h1>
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
    </>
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
