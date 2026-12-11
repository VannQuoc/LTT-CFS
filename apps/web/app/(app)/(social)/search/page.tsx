import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SearchView } from '@/features/search';

export const metadata: Metadata = { title: 'Tìm kiếm' };

export default function SearchPage() {
  return (
    <Suspense>
      <SearchView />
    </Suspense>
  );
}
