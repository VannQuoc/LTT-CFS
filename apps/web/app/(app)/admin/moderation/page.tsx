import type { Metadata } from 'next';
import { QueuePicker } from '@/features/admin/moderation/queue-view';

export const metadata: Metadata = { title: 'Kiểm duyệt' };

export default function ModerationEntry() {
  return <QueuePicker />;
}
