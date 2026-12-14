'use client';

export { AccountProvider, useAccount } from './components/account-provider';
export { AccountMenu } from './components/account-menu';
export { SessionGate } from './components/session-gate';
export { canOpenAdmin } from './model/route-access';
export { useSignOut } from './model/use-sign-out';
export {
  adminAccess,
  hasManagedFlag,
  useActingAccount,
  useAdminAccess,
  useManagementScopes,
} from './model/management';
export type { AdminAccess } from './model/management';
export {
  getSession,
  tokenSubject,
  tokenSessionId,
  useSession,
} from './model/session';
export {
  authClient,
  campusClient,
  mediaClient,
  messagingClient,
  notificationClient,
  p1Client,
  realtimeClient,
  sessionSync,
  storyClient,
  userSettingsClient,
  useSessionKeeper,
} from './model/session-runtime';
