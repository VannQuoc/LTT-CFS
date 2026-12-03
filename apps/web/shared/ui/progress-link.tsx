'use client';

import Link, { useLinkStatus } from 'next/link';
import type { ComponentProps } from 'react';

function LinkProgress() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      className="route-progress"
      role="status"
      aria-label="Đang chuyển trang"
    />
  ) : null;
}

export function ProgressLink({
  children,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link {...props}>
      {children}
      <LinkProgress />
    </Link>
  );
}
