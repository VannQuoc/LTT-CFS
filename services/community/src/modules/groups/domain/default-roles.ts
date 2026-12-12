export const defaultSpaces = ['public', 'members', 'announcements'] as const;

export const announcementPermissions = ['POST', 'CREATE_POLL'] as const;

export function compileRolePreset<P extends string>(
  roles: readonly {
    name: string;
    permissions: readonly P[];
    announcements: boolean;
  }[],
  permissionBit: Readonly<Record<P, bigint>>,
) {
  return roles.map(({ name, permissions, announcements }, position) => ({
    name,
    position,
    announcements,
    permissions: permissions.reduce(
      (bits, flag) => bits | permissionBit[flag],
      0n,
    ),
  }));
}
