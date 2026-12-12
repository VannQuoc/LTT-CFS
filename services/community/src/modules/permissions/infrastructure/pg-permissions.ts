import { sql } from '@ltt/db-kit';
import { hasPermission, permissionFlags } from '@ltt/contracts';
import type { myManagementScopesResult } from '@ltt/contracts';
import type { z } from 'zod';
import { capabilities } from '../../accounts/domain/account-types.js';
import type { AccountType } from '../../accounts/domain/account-types.js';
import type { ManagerRole } from '../../accounts/domain/page-managers.js';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { PermissionSnapshotStore } from '../application/permissions.js';
import { computePermissions } from '../domain/permissions.js';
import type { GroupSnapshot, SpaceOverwrites } from '../domain/permissions.js';

type Member = NonNullable<GroupSnapshot['member']>;
type GroupRow = {
  type: GroupSnapshot['type'];
  school_id: string | null;
  active: boolean;
  owner_user_id: string | null;
  everyone: string;
  status: Member['status'] | null;
  timeout_until: string | null;
  roles: (Omit<Member['roles'][number], 'permissions'> & {
    permissions: string;
  })[];
};

function toSnapshot(row: GroupRow): GroupSnapshot {
  return {
    type: row.type,
    ownerUserId: row.owner_user_id,
    everyone: BigInt(row.everyone),
    member:
      row.status === null
        ? null
        : {
            status: row.status,
            timeoutUntil:
              row.timeout_until === null ? null : new Date(row.timeout_until),
            roles: row.roles.map((role) => ({
              ...role,
              permissions: BigInt(role.permissions),
            })),
          },
  };
}

export async function myMemberships(
  db: DbSession,
  userId: string,
  after: string | undefined,
  limit: number,
) {
  const rows = await db.execute<
    Omit<GroupRow, 'roles'> & {
      id: string;
      name: string;
      roles: (GroupRow['roles'][number] & { name: string })[];
    }
  >(sql`
    WITH page AS (
      SELECT g.*, m.status AS member_status, m.timeout_until
      FROM memberships m JOIN groups g ON g.id = m.group_id
      JOIN groups school ON school.id = g.school_id AND school.status = 'active'
      WHERE m.user_id = ${userId} AND m.status = 'active' AND g.status = 'active'
        AND (${after ?? null}::uuid IS NULL OR g.id > ${after ?? null}::uuid)
        AND NOT EXISTS (SELECT 1 FROM memberships banned WHERE banned.user_id = m.user_id
          AND banned.group_id IN (g.school_id, g.parent_id) AND banned.status = 'banned')
      ORDER BY g.id LIMIT ${limit + 1}
    )
    SELECT g.id, g.name, g.type, g.owner_user_id, g.school_id, true AS active,
      g.member_status AS status, to_json(g.timeout_until) #>> '{}' AS timeout_until,
      coalesce(everyone.permissions::text, '0') AS everyone,
      coalesce(assigned.roles, '[]'::json) AS roles
    FROM page g
    LEFT JOIN roles everyone ON everyone.group_id = g.id AND everyone.is_everyone
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object('id', r.id, 'position', r.position,
        'permissions', r.permissions::text, 'name', r.name)
        ORDER BY r.position DESC, r.id) AS roles
      FROM member_roles mr JOIN roles r ON r.group_id = mr.group_id AND r.id = mr.role_id
      WHERE mr.group_id = g.id AND mr.user_id = ${userId}
    ) assigned ON true
    ORDER BY g.id
  `);
  const now = new Date();
  const page = rows.slice(0, limit);
  return {
    items: page.map((row) => {
      // Quyền đăng bài không kế thừa từ nhóm cha.
      const bits = computePermissions({
        userId,
        group: toSnapshot(row),
        ancestors: [],
        now,
      });
      const canPost =
        hasPermission(bits, 'VIEW_SPACE') && hasPermission(bits, 'POST');
      return {
        id: row.id,
        type: row.type,
        name: row.name,
        roleNames: row.roles.map((role) => role.name),
        canPost,
        canPostAnonymously: canPost && hasPermission(bits, 'POST_ANONYMOUS'),
      };
    }),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}

type OverwriteRow = {
  target_type: 'role' | 'member' | null;
  target_id: string;
  is_everyone: boolean | null;
  allow: string;
  deny: string;
};

async function loadGroups(
  session: DbSession,
  userId: string,
  ids: readonly string[],
) {
  if (!ids.length) return [];
  return session.execute<GroupRow & { root: string }>(sql`
    WITH RECURSIVE lineage AS (
      SELECT id, type, parent_id, school_id, owner_user_id, status, id AS root, 0 AS depth
      FROM groups WHERE id IN (${sql.join(
        ids.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})
      UNION ALL
      SELECT parent.id, parent.type, parent.parent_id, parent.school_id,
             parent.owner_user_id, parent.status, child.root, child.depth + 1
      FROM groups AS parent JOIN lineage AS child
        ON parent.id = child.parent_id AND parent.school_id = child.school_id
      WHERE child.depth < 2
    )
    SELECT g.root, g.type, g.school_id, g.owner_user_id, g.status = 'active' AS active,
           COALESCE(everyone.permissions::text, '0') AS everyone,
           m.status, to_json(m.timeout_until) #>> '{}' AS timeout_until,
           COALESCE(assigned.roles, '[]'::json) AS roles
    FROM lineage g
    LEFT JOIN roles AS everyone ON everyone.group_id = g.id AND everyone.is_everyone
    LEFT JOIN memberships m ON m.group_id = g.id AND m.user_id = ${userId}
    LEFT JOIN LATERAL (
      SELECT json_agg(json_build_object(
        'id', r.id, 'position', r.position, 'permissions', r.permissions::text
      )) AS roles
      FROM member_roles mr JOIN roles r ON r.id = mr.role_id AND r.group_id = mr.group_id
      WHERE mr.group_id = m.group_id AND mr.user_id = m.user_id
    ) AS assigned ON true
    ORDER BY g.root, g.depth
  `);
}

export function myManagementScopes(
  db: ServiceDatabase,
  userId: string,
  after: string | undefined,
  limit: number,
) {
  const [kind = null, id = null] = after?.split(':') ?? [];
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
    );
    const rows = await tx.execute<
      | { kind: 'group'; id: string; name: string }
      | {
          kind: 'account';
          id: string;
          name: string;
          type: AccountType;
          role: ManagerRole;
        }
    >(sql`
      SELECT * FROM (
        SELECT 'group' AS kind, g.id, g.name, g.type, NULL::text AS role
        FROM memberships m JOIN groups g ON g.id = m.group_id
        WHERE m.user_id = ${userId} AND m.status = 'active' AND g.status = 'active'
        UNION ALL
        SELECT 'account' AS kind, a.id, a.display_name AS name, a.type, am.role
        FROM account_managers am JOIN accounts a ON a.id = am.account_id
        WHERE am.user_id = ${userId} AND a.status = 'active'
      ) candidates
      WHERE ${kind}::text IS NULL OR (kind, id) > (${kind}::text, ${id}::uuid)
      ORDER BY kind, id LIMIT ${limit + 1}
    `);
    const page = rows.slice(0, limit);
    const grouped = new Map<string, GroupRow[]>();
    for (const row of await loadGroups(
      tx,
      userId,
      page.flatMap((item) => (item.kind === 'group' ? [item.id] : [])),
    )) {
      const lineage = grouped.get(row.root) ?? [];
      lineage.push(row);
      grouped.set(row.root, lineage);
    }
    const cursor = page.at(-1);
    const result: z.infer<typeof myManagementScopesResult> = {
      schools: [],
      groups: [],
      accounts: [],
      nextCursor:
        cursor && rows.length > limit ? `${cursor.kind}:${cursor.id}` : null,
    };
    const now = new Date();
    for (const item of page) {
      if (item.kind === 'account') {
        const { kind: _kind, ...account } = item;
        if (capabilities(account.type).canActAs) result.accounts.push(account);
        continue;
      }
      const [row, ...parents] = grouped.get(item.id) ?? [];
      if (
        !row ||
        parents.some((parent) => !parent.active || parent.status === 'banned')
      )
        continue;
      const bits = computePermissions({
        userId,
        group: toSnapshot(row),
        ancestors: parents.map(toSnapshot),
        now,
      });
      const entry = {
        id: item.id,
        type: row.type,
        name: item.name,
        flags: permissionFlags.filter((flag) => hasPermission(bits, flag)),
      };
      if (row.type === 'school') {
        if (
          entry.flags.includes('MANAGE_SCHOOL_SETTINGS') ||
          entry.flags.includes('MODERATE_REPORTS')
        )
          result.schools.push(entry);
      } else if (
        entry.flags.some(
          (flag) =>
            flag === 'MANAGE_GROUP' ||
            flag === 'MANAGE_ROLES' ||
            flag === 'MANAGE_SPACES',
        )
      ) {
        result.groups.push(entry);
      }
    }
    return result;
  });
}

async function loadSpace(
  session: DbSession,
  userId: string,
  groupId: string,
  spaceId: string,
) {
  const rows = await session.execute<OverwriteRow>(sql`
    SELECT o.target_type, o.target_id, r.is_everyone, o.allow::text, o.deny::text
    FROM spaces s
    LEFT JOIN space_overwrites o ON o.space_id = s.id
      AND (o.target_type = 'role' OR (o.target_type = 'member' AND o.target_id = ${userId}))
    LEFT JOIN roles r ON o.target_type = 'role' AND r.id = o.target_id AND r.group_id = s.group_id
    WHERE s.id = ${spaceId} AND s.group_id = ${groupId}
  `);
  if (!rows.length) return undefined;

  const space: SpaceOverwrites = { roles: [] };
  for (const row of rows) {
    if (row.target_type === null) continue;
    const overwrite = { allow: BigInt(row.allow), deny: BigInt(row.deny) };
    if (row.target_type === 'member') space.member = overwrite;
    else if (row.is_everyone) space.everyone = overwrite;
    else space.roles.push({ roleId: row.target_id, ...overwrite });
  }
  return space;
}

export class PgPermissionSnapshots implements PermissionSnapshotStore {
  private readonly database: ServiceDatabase;

  private readonly session: DbSession | undefined;

  constructor(database: ServiceDatabase, session?: DbSession) {
    this.database = database;
    this.session = session;
  }

  async load(userId: string, groupId: string, spaceId?: string) {
    if (this.session || spaceId === undefined)
      return this.loadSnapshot(
        this.session ?? this.database,
        userId,
        groupId,
        spaceId,
      );
    return this.database.transaction(async (session) => {
      // Đọc vai trò và ghi đè trong cùng snapshot khi có cập nhật đồng thời.
      await session.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
      );
      return this.loadSnapshot(session, userId, groupId, spaceId);
    });
  }

  private async loadSnapshot(
    session: DbSession,
    userId: string,
    groupId: string,
    spaceId?: string,
  ) {
    const [row, ...parents] = await loadGroups(session, userId, [groupId]);
    if (!row) return undefined;
    const group = toSnapshot(row);
    const ancestors = parents.map(toSnapshot);
    const schoolId = row.school_id;
    const active = row.active;
    if (spaceId === undefined) return { group, ancestors, schoolId, active };

    const space = await loadSpace(session, userId, groupId, spaceId);
    return space && { group, space, ancestors, schoolId, active };
  }
}
