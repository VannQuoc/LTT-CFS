import type { Metadata } from 'next';
import { DeviceList } from '@/features/auth/components/device-list';

export const metadata: Metadata = {
  title: 'Thiết bị đang đăng nhập',
};

export default function DevicesPage() {
  return (
    <main className="mx-auto flex w-full max-w-[600px] flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-[length:var(--text-24)] leading-[1.3] font-semibold text-fg">
          Thiết bị đang đăng nhập
        </h1>
        <p className="text-[length:var(--text-15)] text-fg-muted">
          Thấy thiết bị lạ thì đăng xuất nó, rồi đổi mật khẩu.
        </p>
      </header>
      <DeviceList />
    </main>
  );
}
