'use client';

import { GraduationCapIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAdminAccess, useManagementScopes } from '@/features/auth';
import { useMyProfile } from '@/features/profile';
import { Button, EmptyState, ErrorState } from '@/shared/ui';
import { ProgressLink } from '@/shared/ui/progress-link';
import { RouteSkeleton } from '@/shared/ui/route-skeleton';

/**
 * Lối vào cài đặt trường: một trường thì mở luôn, nhiều trường thì cho chọn.
 * Admin hệ thống chưa có vai ở trường nào thì mở trường trong hồ sơ.
 */
export function SchoolPicker() {
  const router = useRouter();
  const scopes = useManagementScopes();
  const { access } = useAdminAccess();
  const profile = useMyProfile();
  const schools = access.schoolSettings;
  const target =
    schools.length === 1
      ? schools[0]!.id
      : schools.length === 0 && access.system
        ? profile.data?.schoolId
        : undefined;
  useEffect(() => {
    if (target) router.replace('/admin/school/' + target + '/settings');
  }, [target, router]);

  if (scopes.isError || profile.isError)
    return (
      <ErrorState
        title="Chưa tải được danh sách trường"
        description="Kiểm tra kết nối rồi thử lại."
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void scopes.refetch();
              void profile.refetch();
            }}
          >
            Thử lại
          </Button>
        }
      />
    );
  if (scopes.isPending || profile.isPending || target) return <RouteSkeleton />;
  if (schools.length > 1)
    return (
      <>
        <header className="admin-page-head">
          <h1>Chọn trường</h1>
        </header>
        <ul className="category-cards">
          {schools.map((school) => (
            <li key={school.id}>
              <ProgressLink
                className="category-card"
                href={'/admin/school/' + school.id + '/settings'}
              >
                <span className="category-card-title">
                  {school.name}{' '}
                  <GraduationCapIcon size={18} aria-hidden="true" />
                </span>
              </ProgressLink>
            </li>
          ))}
        </ul>
      </>
    );
  return (
    <EmptyState
      title="Chưa có trường nào để cài đặt"
      description="Bạn cần quyền cài đặt trường, hoặc gắn trường vào hồ sơ của tài khoản quản trị."
    />
  );
}
