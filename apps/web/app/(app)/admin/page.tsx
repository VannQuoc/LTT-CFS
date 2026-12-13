import type { Metadata } from 'next';
import { AdminHome } from '@/features/admin/manage-view';

export const metadata: Metadata = { title: 'Quản trị' };

export default function AdminPage() {
  return <AdminHome />;
}
