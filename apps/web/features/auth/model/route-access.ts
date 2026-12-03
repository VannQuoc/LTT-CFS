import type { Account } from '@/shared/api/p1-client';
import type { SessionStatus } from './session-runtime';

export function homeDestination(status: SessionStatus) {
  return status === 'signed-in' ? '/feed' : null;
}

export function canOpenAdmin(account: Account | undefined) {
  return account?.systemAdmin === true;
}
