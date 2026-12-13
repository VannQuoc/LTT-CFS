import type { Metadata } from 'next';
import { Suspense } from 'react';
import { QueueView } from '@/features/admin/moderation/queue-view';

export const metadata: Metadata = { title: 'Kiểm duyệt nhóm' };

export default async function GroupModerationPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return (
    <Suspense>
      <QueueView scope={{ tier: 'group', scopeId: groupId }} />
    </Suspense>
  );
}
