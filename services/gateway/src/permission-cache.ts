import {
  accountPermissionsChangedPayload,
  communityAccountPermissionsChanged,
  communityPermissionsChanged,
  communityRoutes,
  eventEnvelope,
  managerPermissionResult,
  permissionsChangedPayload,
  permissionResult,
  settingsRegistry,
} from '@ltt/contracts';
import type { createNatsConnector } from '@ltt/service-kit';
import type { createInternalHttp } from './internal-http.js';

type Scope =
  | { userId: string; accountId: string }
  | { userId: string; groupId: string; spaceId: string };

function boundedCache<S extends Scope, T>(
  ttlMs: () => number,
  maxEntries: () => number,
  refreshAttempts: () => number,
) {
  const entries = new Map<string, { scope: S; value: T; expiresAt: number }>();
  let generation = 0;
  return {
    async read(key: string, scope: S, load: () => Promise<T>) {
      const maxAttempts = refreshAttempts();
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const now = performance.now();
        const cached = entries.get(key);
        if (cached && cached.expiresAt > now) return cached.value;
        const started = generation;
        const value = await load();
        if (started !== generation) continue;
        entries.delete(key);
        while (entries.size >= maxEntries()) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
        entries.set(key, { scope, value, expiresAt: now + ttlMs() });
        return value;
      }
      throw new Error('Quyền thay đổi trong lúc kiểm tra.');
    },
    invalidate(matches: (scope: S) => boolean) {
      generation++;
      for (const [key, { scope }] of entries)
        if (matches(scope)) entries.delete(key);
    },
  };
}

export async function subscribePermissionChanges(
  connection: Awaited<ReturnType<ReturnType<typeof createNatsConnector>>>,
  permissions: ReturnType<typeof createPermissionCache>,
  failed: () => void,
) {
  for (const subject of [
    communityPermissionsChanged,
    communityAccountPermissionsChanged,
  ]) {
    connection.subscribe(`evt.${subject}`, {
      callback(error, message) {
        try {
          if (error) throw error;
          permissions.invalidate(subject, message.json());
        } catch {
          permissions.clear();
          failed();
        }
      },
    });
  }
  await connection.flush();
}

export function createPermissionCache({
  call,
  ttlMs,
  maxEntries,
  refreshAttempts = () =>
    settingsRegistry['community.permissions.gatewayRefreshAttempts'].default,
}: {
  call: ReturnType<typeof createInternalHttp>;
  ttlMs(): number;
  maxEntries(): number;
  refreshAttempts?(): number;
}) {
  const managers = boundedCache<
    { userId: string; accountId: string },
    ReturnType<typeof managerPermissionResult.parse>['manager']
  >(ttlMs, maxEntries, refreshAttempts);
  const spaces = boundedCache<
    { userId: string; groupId: string; spaceId: string },
    ReturnType<typeof permissionResult.parse> | null
  >(ttlMs, maxEntries, refreshAttempts);

  return {
    manager(userId: string, accountId: string, requestId: string) {
      const scope = {
        userId: userId.toLowerCase(),
        accountId: accountId.toLowerCase(),
      };
      return managers.read(
        `${scope.userId}:${scope.accountId}`,
        scope,
        async () => {
          const response = await call(
            'community',
            communityRoutes.managerPermission,
            { query: scope, requestId },
          );
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error('Không kiểm tra được vai trò quản lý.');
          }
          return managerPermissionResult.parse(await response.json()).manager;
        },
      );
    },
    space(userId: string, groupId: string, spaceId: string, requestId: string) {
      const scope = {
        userId: userId.toLowerCase(),
        groupId: groupId.toLowerCase(),
        spaceId: spaceId.toLowerCase(),
      };
      return spaces.read(
        `${scope.userId}:${scope.groupId}:${scope.spaceId}`,
        scope,
        async () => {
          const response = await call(
            'community',
            communityRoutes.permissionCheck,
            { query: scope, requestId },
          );
          if (!response.ok) {
            await response.body?.cancel();
            if (response.status === 404) return null;
            throw new Error('Không kiểm tra được quyền theo không gian.');
          }
          return permissionResult.parse(await response.json());
        },
      );
    },
    invalidate(subject: string, envelope: unknown) {
      const { payload } = eventEnvelope.parse(envelope);
      if (subject === communityAccountPermissionsChanged) {
        const { userId, accountId } =
          accountPermissionsChangedPayload.parse(payload);
        managers.invalidate(
          (scope) => scope.userId === userId && scope.accountId === accountId,
        );
      } else if (subject === communityPermissionsChanged) {
        const { groupId, userIds } = permissionsChangedPayload.parse(payload);
        // Quyền của nhóm cha có thể được kế thừa bởi nhóm con.
        const affected = new Set(userIds);
        spaces.invalidate(
          (scope) =>
            scope.groupId === groupId ||
            !affected.size ||
            affected.has(scope.userId),
        );
      }
    },
    clear() {
      managers.invalidate(() => true);
      spaces.invalidate(() => true);
    },
  };
}
