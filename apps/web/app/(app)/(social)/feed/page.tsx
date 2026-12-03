import type { Metadata } from 'next';
import { Feed } from '@/features/feed/feed';

export const metadata: Metadata = { title: 'Bảng tin' };

export default function FeedPage() {
  return <Feed />;
}
