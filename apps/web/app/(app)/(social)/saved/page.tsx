import type { Metadata } from 'next';
import { SavedPosts } from '@/features/feed';

export const metadata: Metadata = { title: 'Đã lưu' };

export default function SavedPage() {
  return <SavedPosts />;
}
