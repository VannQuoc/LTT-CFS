'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Account } from '@/shared/api/p1-client';
import { useSession } from '../model/session';
import { p1Client } from '../model/session-runtime';

type AccountResult =
  | { status: 'checking' }
  | { status: 'ready'; account: Account }
  | { status: 'error'; cause: unknown };

const checking: AccountResult = { status: 'checking' };
const AccountContext = createContext<AccountResult>(checking);

export function AccountProvider({ children }: { children: ReactNode }) {
  const token = useSession()?.accessToken;
  const [snapshot, setSnapshot] = useState<{
    token: string;
    result: AccountResult;
  }>();

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    void p1Client.me(controller.signal).then(
      (account) => {
        if (!controller.signal.aborted)
          setSnapshot({ token, result: { status: 'ready', account } });
      },
      (cause: unknown) => {
        if (!controller.signal.aborted)
          setSnapshot({ token, result: { status: 'error', cause } });
      },
    );
    return () => controller.abort();
  }, [token]);

  return (
    <AccountContext.Provider
      value={snapshot && snapshot.token === token ? snapshot.result : checking}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  return useContext(AccountContext);
}
