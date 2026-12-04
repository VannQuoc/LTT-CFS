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
  const snapshot = await store.load(userId, groupId, spaceId);
  return snapshot && computePermissions({ userId, ...snapshot, now });
}
