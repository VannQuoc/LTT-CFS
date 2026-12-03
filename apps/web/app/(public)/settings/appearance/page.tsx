import type { Metadata } from 'next';
import { AppearanceShell } from '@/features/appearance/appearance-shell';

export const metadata: Metadata = { title: 'Giao diện' };

export default function AppearancePage() {
  return <AppearanceShell />;
}
