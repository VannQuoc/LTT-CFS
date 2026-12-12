import type { Metadata } from 'next';
import { TeacherDetail } from '@/features/campus';

export const metadata: Metadata = { title: 'Thầy cô' };

export default async function TeacherPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TeacherDetail id={id} />;
}
