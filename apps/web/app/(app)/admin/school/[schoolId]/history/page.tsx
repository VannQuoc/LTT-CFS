import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HistoryView } from '@/features/admin/settings/history-view';

export const metadata: Metadata = { title: 'Lịch sử cài đặt trường' };

export default async function SchoolHistoryPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  return (
    <Suspense>
      <HistoryView
        scope={{ kind: 'school', id: schoolId }}
        title="Cài đặt trường"
      />
    </Suspense>
  );
}
