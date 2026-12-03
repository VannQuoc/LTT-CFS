import type { ReactNode } from 'react';

/** Khung chung cho các màn tài khoản: một cột hẹp, không trang trí (Plan 2 §2). */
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
    <main className="mx-auto flex min-h-dvh w-full max-w-[400px] flex-col justify-center gap-6 px-4 py-12">
      <header className="flex flex-col gap-2">
        <p className="font-heading text-[15px] font-semibold text-accent-ink">
          LTT Confession
        </p>
        <h1 className="font-heading text-[24px] leading-[1.3] font-semibold text-fg">
          {title}
        </h1>
      </header>
      {children}
      {footer ? (
        <footer className="text-[15px] text-fg-muted">{footer}</footer>
      ) : null}
    </main>
  );
}

/** Thông báo trong form: lỗi đọc ngay bằng trình đọc màn hình, thành công thì lịch sự. */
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
          ? 'rounded-sm border border-danger px-3 py-2 text-[15px] text-danger'
          : 'rounded-sm border border-success px-3 py-2 text-[15px] text-success'
      }
    >
      {children}
    </p>
  );
}
