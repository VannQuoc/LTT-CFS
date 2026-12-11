import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ComposeForm } from '@/features/compose';

export const metadata: Metadata = { title: 'Viết bài' };

export default function ComposePage() {
  return (
    <main className="page">
      <Suspense>
        <ComposeForm />
      </Suspense>
    </main>
  );
}
