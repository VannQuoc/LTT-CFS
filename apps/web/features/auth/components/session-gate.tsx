'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useEffect } from 'react';
import type { ReactNode } from 'react';
import { Button, ErrorState, Skeleton } from '@/shared/ui';
import { tokenSubject, useSession } from '../model/session';
import { useSessionKeeper } from '../model/session-runtime';

/**
 * Cửa vào phần app. Server không có phiên của người dùng (Plan 2 §10), nên client tự
 * lấy access token bằng refresh cookie rồi mới hiện nội dung.
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const status = useSessionKeeper();
  const session = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signed-out') router.replace('/dang-nhap');
  }, [status, router]);

  if (status === 'signed-in') {
    // Đổi tài khoản ở tab khác thì dựng lại toàn bộ phần app, không giữ dữ liệu cũ.
    return (
      <Fragment key={session ? tokenSubject(session.accessToken) : ''}>
        {children}
      </Fragment>
    );
  }
  if (status === 'offline') {
    return (
      <ErrorState
        title="Chưa kết nối được"
        description="Kiểm tra mạng rồi thử lại. Bạn vẫn đang đăng nhập."
        action={
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Thử lại
          </Button>
        }
      />
    );
  }
  return (
    <div
      className="mx-auto flex w-full max-w-[600px] flex-col gap-3 px-4 py-8"
      aria-busy="true"
    >
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
