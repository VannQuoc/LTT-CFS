import type { Metadata } from 'next';
import { TeacherList } from '@/features/campus';

export const metadata: Metadata = { title: 'Thầy cô' };

export default function TeachersPage() {
  return <TeacherList />;
}
