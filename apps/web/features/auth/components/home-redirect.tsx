'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { homeDestination } from '../model/route-access';
import { useSessionKeeper } from '../model/session-runtime';

export function HomeRedirect() {
  const status = useSessionKeeper();
  const router = useRouter();
  const destination = homeDestination(status);
  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);
  return null;
}
