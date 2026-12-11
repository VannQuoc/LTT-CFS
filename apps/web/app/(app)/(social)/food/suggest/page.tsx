import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SuggestPlace } from '@/features/campus';

export const metadata: Metadata = { title: 'Thêm quán' };

export default function SuggestPlacePage() {
  return (
    <Suspense>
      <SuggestPlace />
    </Suspense>
  );
}
