'use client';

import { AccountProvider, useSessionKeeper } from '@/features/auth';
import { SocialShell } from '@/features/shell/social-shell';
import { PublicHeader } from '@/shared/ui/public-header';
import { AppearanceSettings } from './appearance-settings';

export function AppearanceShell() {
  const signedIn = useSessionKeeper() === 'signed-in';

  if (signedIn) {
    return (
      <AccountProvider>
        <SocialShell>
          <AppearanceSettings />
        </SocialShell>
      </AccountProvider>
    );
  }

  return (
    <>
      <PublicHeader />
      <div className="social-content">
        <AppearanceSettings />
      </div>
    </>
  );
}
