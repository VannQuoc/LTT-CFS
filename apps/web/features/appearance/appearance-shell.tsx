'use client';

import { AccountProvider, useSessionKeeper } from '@/features/auth';
import { AppShell } from '@/features/shell';
import { QueryProvider } from '@/shared/api/query-provider';
import { PublicHeader } from '@/shared/ui/public-header';
import { AppearanceSettings } from './appearance-settings';

export function AppearanceShell() {
  const signedIn = useSessionKeeper() === 'signed-in';

  if (signedIn) {
    return (
      <QueryProvider>
        <AccountProvider>
          <AppShell>
            <AppearanceSettings />
          </AppShell>
        </AccountProvider>
      </QueryProvider>
    );
  }

  return (
    <>
      <PublicHeader />
      <div className="guest-page">
        <AppearanceSettings />
      </div>
    </>
  );
}
