import type { Metadata } from 'next';
import { TimetableView } from '@/features/campus';

export const metadata: Metadata = { title: 'Thời khoá biểu' };

export default function TimetablePage() {
  return <TimetableView />;
}
