import type { Metadata } from 'next';
import { AdminOverview } from '@/features/admin/admin-views';

export const metadata: Metadata = { title: 'Tổng quan quản trị' };

export default function AdminPage() {
  return <AdminOverview />;
}
