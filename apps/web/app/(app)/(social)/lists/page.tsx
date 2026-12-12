import type { Metadata } from 'next';
import { SavedLists } from '@/features/campus';

export const metadata: Metadata = { title: 'Danh sách của tôi' };

export default function ListsPage() {
  return <SavedLists />;
}
