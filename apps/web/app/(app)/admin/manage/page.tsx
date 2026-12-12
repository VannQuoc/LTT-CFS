import type { Metadata } from 'next';
import { ManageView } from '@/features/admin/manage-view';

export const metadata: Metadata = { title: 'Quản lý của tôi' };

export default function ManagePage() {
  return <ManageView />;
}
