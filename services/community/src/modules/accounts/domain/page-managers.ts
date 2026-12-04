export type ManagerRole = 'owner' | 'admin' | 'editor';
export type AssignableRole = Exclude<ManagerRole, 'owner'>;
export type PageAction =
  | 'postAsPage'
  | 'editOwnPagePost'
  | 'editOthersPagePost'
  | 'readInbox'
  | 'editProfile'
  | 'manageManagers'
  | 'transferOwnership'
  | 'deletePage';

const rolesByAction = {
  postAsPage: ['owner', 'admin', 'editor'],
  editOwnPagePost: ['owner', 'admin', 'editor'],
  editOthersPagePost: ['owner', 'admin'],
  readInbox: ['owner', 'admin'],
  editProfile: ['owner', 'admin'],
  transferOwnership: ['owner'],
  deletePage: ['owner'],
} satisfies Record<Exclude<PageAction, 'manageManagers'>, ManagerRole[]>;

export function canPerform(
  role: ManagerRole,
  action: PageAction,
  context?: { targetRole: ManagerRole; newRole?: AssignableRole },
): boolean {
  if (action !== 'manageManagers') {
    const roles: readonly ManagerRole[] = rolesByAction[action];
    return roles.includes(role);
  }
  if (!context || context.targetRole === 'owner') return false;
  return (
    role === 'owner' ||
    (role === 'admin' &&
      context.targetRole === 'editor' &&
      context.newRole === undefined)
  );
}
