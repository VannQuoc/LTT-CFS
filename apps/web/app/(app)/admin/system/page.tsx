import type { Metadata } from 'next';
import { StatusView } from '@/features/admin/settings/system-views';

export const metadata: Metadata = { title: 'Tình trạng hệ thống' };

export default function SystemStatusPage() {
  return <StatusView />;
}
