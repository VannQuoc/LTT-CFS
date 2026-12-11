'use client';

import { ArrowLeftIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useMyProfile } from '@/features/profile';
import { P1Error } from '@/shared/api/p1-client';
import { Button, EmptyState, ErrorState, Skeleton } from '@/shared/ui';

/** Trường của người xem lấy từ hồ sơ; null khi hồ sơ chưa khai báo trường. */
export function useSchoolId() {
  const profile = useMyProfile();
  return {
    schoolId: profile.data?.schoolId ?? null,
    pending: profile.isPending,
    error: profile.isError,
    retry: () => void profile.refetch(),
  };
}

export function BackBar({
  title,
  titleId,
  fallback,
  action,
}: {
  title: string;
  titleId: string;
  fallback: string;
  action?: ReactNode;
}) {
  const router = useRouter();
  return (
    <div className="page-bar">
      <button
        type="button"
        className="icon-control"
        aria-label="Quay lại"
        onClick={() =>
          window.history.length > 1 ? router.back() : router.push(fallback)
        }
      >
        <ArrowLeftIcon size={22} aria-hidden="true" />
      </button>
      <h1 id={titleId} className="page-bar-title">
        {title}
      </h1>
      {action}
    </div>
  );
}

/**
 * Bọc màn campus: chờ hồ sơ, báo khi chưa có trường, rồi đưa schoolId xuống.
 */
export function SchoolGate({
  children,
}: {
  children: (schoolId: string) => ReactNode;
}) {
  const { schoolId, pending, error, retry } = useSchoolId();
  if (pending) return <Skeleton className="h-40 w-full" />;
  if (error)
    return (
      <ErrorState
        title="Chưa tải được hồ sơ"
        action={
          <Button variant="secondary" onClick={retry}>
            Thử lại
          </Button>
        }
      />
    );
  if (schoolId === null)
    return (
      <EmptyState
        title="Bạn chưa chọn trường"
        description="Thầy cô và quán quanh trường chỉ hiện cho học sinh của trường."
        action={
          <Button asChild variant="secondary">
            <Link href="/settings/profile">Mở hồ sơ</Link>
          </Button>
        }
      />
    );
  return children(schoolId);
}

/** Lỗi campus: 404 nghĩa là trường chưa mở tính năng hoặc mục không còn. */
export function CampusError({
  error,
  onRetry,
  missing,
}: {
  error: unknown;
  onRetry: () => void;
  missing: string;
}) {
  if (error instanceof P1Error && error.status === 404)
    return (
      <EmptyState
        title={missing}
        description="Trường bạn có thể chưa mở tính năng này, hoặc mục này không còn."
      />
    );
  if (error instanceof P1Error && error.status === 403)
    return (
      <EmptyState
        title="Bạn chưa xem được mục này"
        description="Chỉ thành viên của trường mới xem được. Hỏi ban quản lý trường để được thêm vào."
      />
    );
  return (
    <ErrorState
      title="Chưa tải được"
      action={
        <Button variant="secondary" onClick={onRetry}>
          Thử lại
        </Button>
      }
    />
  );
}
