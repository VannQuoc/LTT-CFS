import type { Metadata } from 'next';
import { AdminPosts } from '@/features/admin/admin-views';

export const metadata: Metadata = { title: 'Quản trị bài viết' };

export default function AdminPostsPage() {
  return <AdminPosts />;
}
