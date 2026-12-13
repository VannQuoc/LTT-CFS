import type { Metadata } from 'next';
import { Suspense } from 'react';
import { QueueView } from '@/features/admin/moderation/queue-view';

export const metadata: Metadata = { title: 'Kiểm duyệt trường' };

export default async function SchoolModerationPage({
  params,
}: {
  params: Promise<{ schoolId: string }>;
}) {
  const { schoolId } = await params;
  return (
    <Suspense>
      <QueueView scope={{ tier: 'school', scopeId: schoolId }} />
    </Suspense>
  );
}
