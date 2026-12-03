import type { Metadata } from 'next';
import { AdminUsers } from '@/features/admin/admin-views';

export const metadata: Metadata = { title: 'Quản trị người dùng' };

export default function AdminUsersPage() {
  return <AdminUsers />;
}
