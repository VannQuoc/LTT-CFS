import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HistoryView } from '@/features/admin/settings/history-view';

export const metadata: Metadata = { title: 'Lịch sử thay đổi cài đặt' };

export default function PlatformHistoryPage() {
  return (
    <Suspense>
      <HistoryView scope={{ kind: 'platform' }} title="Cài đặt hệ thống" />
    </Suspense>
  );
}
