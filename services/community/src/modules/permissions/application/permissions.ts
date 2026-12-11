import { computePermissions } from '../domain/permissions.js';
import type { GroupSnapshot, SpaceOverwrites } from '../domain/permissions.js';

export interface PermissionSnapshotStore {
  load(
    userId: string,
    groupId: string,
    spaceId?: string,
  ): Promise<
    | {
        group: GroupSnapshot;
        space?: SpaceOverwrites;
        ancestors: GroupSnapshot[];
        schoolId?: string | null;
        active?: boolean;
      }
    | undefined
  >;
}

export async function effectivePermissions(
  store: PermissionSnapshotStore,
  userId: string,
  groupId: string,
  spaceId?: string,
  now = new Date(),
): Promise<bigint | undefined> {
  return (
    await effectivePermissionDetails(store, userId, groupId, spaceId, now)
  )?.permissions;
}

export async function effectivePermissionDetails(
  store: PermissionSnapshotStore,
  userId: string,
  groupId: string,
  spaceId?: string,
  now = new Date(),
) {
  const snapshot = await store.load(userId, groupId, spaceId);
  if (!snapshot) return undefined;
  return {
    permissions: computePermissions({ userId, ...snapshot, now }),
    member: snapshot.group.member?.status === 'active',
    active: snapshot.active ?? true,
    scope: { type: snapshot.group.type, schoolId: snapshot.schoolId ?? null },
  };
}
