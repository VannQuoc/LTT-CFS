'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMyProfile } from '@/features/profile';
import { Button, EmptyState, ErrorState } from '@/shared/ui';
import { RouteSkeleton } from '@/shared/ui/route-skeleton';

/**
 * Lối vào cài đặt trường. Hiện chưa có API liệt kê các trường mình quản lý, nên
 * mở thẳng trường trong hồ sơ; khi backend có danh sách, trang này thành bộ chọn.
 */
export function SchoolPicker() {
  const profile = useMyProfile();
  const router = useRouter();
  const schoolId = profile.data?.schoolId;
  useEffect(() => {
    if (schoolId) router.replace('/admin/school/' + schoolId + '/settings');
  }, [schoolId, router]);
  if (profile.isError)
    return (
      <ErrorState
        title="Chưa tải được hồ sơ"
        description="Kiểm tra kết nối rồi thử lại."
        action={
          <Button variant="secondary" onClick={() => void profile.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  if (profile.isPending || schoolId) return <RouteSkeleton />;
  return (
    <EmptyState
      title="Hồ sơ của bạn chưa gắn trường"
      description="Cài đặt cấp trường mở theo trường trong hồ sơ. Gắn trường cho tài khoản quản trị rồi quay lại."
    />
  );
}
