import type { Metadata } from 'next';
import { SavedListDetail } from '@/features/campus';

export const metadata: Metadata = { title: 'Danh sách' };

export default async function ListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SavedListDetail id={id} />;
}
