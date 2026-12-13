import type { Metadata } from 'next';
import { Suspense } from 'react';
import { QueueView } from '@/features/admin/moderation/queue-view';

export const metadata: Metadata = { title: 'Kiểm duyệt hệ thống' };

export default function PlatformModerationPage() {
  return (
    <Suspense>
      <QueueView scope={{ tier: 'platform' }} />
    </Suspense>
  );
}
