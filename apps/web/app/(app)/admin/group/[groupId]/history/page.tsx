import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HistoryView } from '@/features/admin/settings/history-view';

export const metadata: Metadata = { title: 'Lịch sử cài đặt nhóm' };

export default async function GroupHistoryPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return (
    <Suspense>
      <HistoryView
        scope={{ kind: 'group', id: groupId }}
        title="Cài đặt nhóm"
      />
    </Suspense>
  );
}
