import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AccountProvider, SessionGate } from '@/features/auth';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <AccountProvider>{children}</AccountProvider>
    </SessionGate>
  );
}
