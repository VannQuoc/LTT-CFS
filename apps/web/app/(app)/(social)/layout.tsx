import type { ReactNode } from 'react';
import { AppShell } from '@/features/shell';

export default function SocialLayout({ children }: { children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
