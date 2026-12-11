import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Feed } from '@/features/feed';

export const metadata: Metadata = { title: 'Trang chủ' };

export default function FeedPage() {
  return (
    <Suspense>
      <Feed />
    </Suspense>
  );
}
