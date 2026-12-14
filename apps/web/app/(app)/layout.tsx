import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AccountProvider, SessionGate } from '@/features/auth';
import { RealtimeProvider } from '@/features/realtime';
import { QueryProvider } from '@/shared/api/query-provider';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <QueryProvider>
        <AccountProvider>
          <RealtimeProvider>{children}</RealtimeProvider>
        </AccountProvider>
      </QueryProvider>
    </SessionGate>
  );
}
