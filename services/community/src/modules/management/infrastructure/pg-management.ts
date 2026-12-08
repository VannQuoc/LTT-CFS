import type { BadgeKind } from '../domain/policy.js';
import { computePermissions } from '../../permissions/domain/permissions.js';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { GroupFailure } from '../../groups/application/group-failure.js';
import { PgPermissionSnapshots } from '../../permissions/infrastructure/pg-permissions.js';
import type {
  ActorState,
  Audit,
  AuditEntry,
  Badge,
  ManagementSession,
  ManagementStore,
  Member,
  Overwrite,
  Role,
  RoleState,
  Space,
  Tag,
  TagState,
} from '../application/store.js';

const roleColumns = sql`id, name, color, position, permissions::text, is_everyone AS "isEveryone"`;
const spaceColumns = sql`id, kind, name, position`;
const tagColumns = sql`id, name, self_assignable AS "selfAssignable"`;

function inserted<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (!row) throw new Error('Thiếu hàng sau khi ghi Community.');
  return row;
}

function duplicate(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === '23505') return true;
  return 'cause' in error && duplicate(error.cause);
}

class PgManagementSession implements ManagementSession {
  private readonly snapshots: PgPermissionSnapshots;
  private readonly db: DbSession;
  private readonly group: string | null;

  constructor(database: ServiceDatabase, db: DbSession, group: string | null) {
    this.db = db;
    this.group = group;
    this.snapshots = new PgPermissionSnapshots(database, db);
  }

  async recordModerationCommand(id: string) {
    const rows = await this.db.execute(sql`INSERT INTO moderation_commands (id)
      VALUES (${id}) ON CONFLICT DO NOTHING RETURNING id`);
    return rows.length === 1;
  }

  async actor(user: string, space?: string): Promise<ActorState | undefined> {
    if (!this.group) return undefined;
    const snapshot = await this.snapshots.load(user, this.group, space);
    if (!snapshot) return undefined;
    return {
      member: snapshot.group.member,
      ownerUserId: snapshot.group.ownerUserId,
      school: snapshot.group.type === 'school',
      permissions: computePermissions({
        ...snapshot,
        userId: user,
        now: new Date(),
      }),
    };
  }

  async target(user: string) {
    if (!this.group) return null;
    return (await this.snapshots.load(user, this.group))?.group.member ?? null;
  }

  async lockGroup() {
    const [row] = await this.db.execute<{ status: 'active' | 'archived' }>(
      sql`SELECT status FROM groups WHERE id = ${this.group} FOR NO KEY UPDATE`,
    );
    return row?.status;
  }

  roles() {
    return this.db.execute<Role>(
      sql`SELECT ${roleColumns} FROM roles WHERE group_id = ${this.group} ORDER BY position`,
    );
  }

  async insertRole(value: RoleState) {
    return inserted(
      await this.db.execute<Role>(sql`
      INSERT INTO roles (group_id, name, color, permissions, position)
      VALUES (${this.group}, ${value.name}, ${value.color}, ${value.permissions}, ${value.position})
      RETURNING ${roleColumns}
    `),
    );
  }

  async updateRole(id: string, value: RoleState) {
    return inserted(
      await this.db.execute<Role>(sql`
      UPDATE roles SET name = ${value.name}, color = ${value.color}, permissions = ${value.permissions}
      WHERE group_id = ${this.group} AND id = ${id} RETURNING ${roleColumns}
    `),
    );
  }

  async shiftRoles(from: number, offset: number) {
    await this.db.execute(sql`SET CONSTRAINTS roles_position_key DEFERRED`);
    await this.db.execute(sql`UPDATE roles SET position = position + ${offset}
      WHERE group_id = ${this.group} AND position >= ${from}`);
  }

  async reorderRoles(ids: string[]) {
    await this.db.execute(sql`SET CONSTRAINTS roles_position_key DEFERRED`);
    await this.db.execute(sql`
      UPDATE roles AS role SET position = ordered.position
      FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) WITH ORDINALITY AS ordered(id, position)
      WHERE role.group_id = ${this.group} AND role.id = ordered.id::uuid AND NOT role.is_everyone
    `);
  }

  async deleteRole(id: string) {
    await this.db.execute(
      sql`DELETE FROM roles WHERE group_id = ${this.group} AND id = ${id}`,
    );
  }

  async hasMemberRole(user: string, id: string) {
    const rows = await this.db.execute(sql`
      SELECT 1 FROM member_roles WHERE group_id = ${this.group} AND user_id = ${user} AND role_id = ${id}
    `);
    return rows.length > 0;
  }

  async setMemberRole(user: string, id: string, add: boolean) {
    if (add)
      await this.db.execute(sql`
      INSERT INTO member_roles (group_id, user_id, role_id) VALUES (${this.group}, ${user}, ${id})
    `);
    else
      await this.db.execute(sql`
      DELETE FROM member_roles WHERE group_id = ${this.group} AND user_id = ${user} AND role_id = ${id}
    `);
  }

  members(cursor: string | null, size: number, showTimeout: boolean) {
    return this.db.execute<Member>(sql`
      SELECT m.user_id AS "userId",
        CASE WHEN ${showTimeout}::boolean
          THEN to_char(m.timeout_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          ELSE NULL END AS "timeoutUntil",
        (SELECT COALESCE(json_agg(role_id ORDER BY role_id), '[]'::json)
          FROM member_roles WHERE group_id = m.group_id AND user_id = m.user_id) AS roles,
        (SELECT COALESCE(json_agg(tag_id ORDER BY tag_id), '[]'::json)
          FROM member_tags WHERE group_id = m.group_id AND user_id = m.user_id) AS tags
      FROM memberships m WHERE m.group_id = ${this.group} AND m.status = 'active'
        AND (${cursor}::uuid IS NULL OR m.user_id > ${cursor}::uuid)
      ORDER BY m.user_id LIMIT ${size}
    `);
  }

  bans(cursor: string | null, size: number) {
    return this.db.execute<{ userId: string }>(sql`
      SELECT user_id AS "userId" FROM memberships WHERE group_id = ${this.group} AND status = 'banned'
        AND (${cursor}::uuid IS NULL OR user_id > ${cursor}::uuid)
      ORDER BY user_id LIMIT ${size}
    `);
  }

  async deleteMember(user: string) {
    await this.db.execute(
      sql`DELETE FROM memberships WHERE group_id = ${this.group} AND user_id = ${user}`,
    );
  }

  async ban(user: string, actor: string) {
    await this.db.execute(sql`
      INSERT INTO memberships (group_id, user_id, status) VALUES (${this.group}, ${user}, 'banned')
      ON CONFLICT (group_id, user_id) DO UPDATE SET status = 'banned'
    `);
    await this.db.execute(sql`
      UPDATE join_requests SET status = 'cancelled', decided_at = clock_timestamp(), decided_by = ${actor}
      WHERE group_id = ${this.group} AND user_id = ${user} AND status = 'pending'
    `);
  }

  async timeout(user: string, minutes: number | null) {
    await this.db.execute(sql`
      UPDATE memberships SET timeout_until = clock_timestamp() + make_interval(mins => ${minutes}::int)
      WHERE group_id = ${this.group} AND user_id = ${user}
    `);
  }

  spaces() {
    return this.db.execute<Space>(
      sql`SELECT ${spaceColumns} FROM spaces WHERE group_id = ${this.group} ORDER BY position, id`,
    );
  }

  async insertSpace(name: string, position: number) {
    return inserted(
      await this.db.execute<Space>(sql`
      INSERT INTO spaces (group_id, kind, name, position) VALUES (${this.group}, 'custom', ${name}, ${position})
      RETURNING ${spaceColumns}
    `),
    );
  }

  async updateSpace(id: string, name: string) {
    await this.db.execute(
      sql`UPDATE spaces SET name = ${name} WHERE group_id = ${this.group} AND id = ${id}`,
    );
  }

  async reorderSpaces(ids: string[]) {
    await this.db.execute(sql`
      UPDATE spaces AS space SET position = ordered.position - 1
      FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb) WITH ORDINALITY AS ordered(id, position)
      WHERE space.group_id = ${this.group} AND space.id = ordered.id::uuid
    `);
  }

  async deleteSpace(id: string) {
    await this.db.execute(
      sql`DELETE FROM spaces WHERE group_id = ${this.group} AND id = ${id}`,
    );
  }

  overwrites(space: string) {
    return this.db.execute<Overwrite>(sql`
      SELECT target_type AS "targetType", target_id AS "targetId", allow::text, deny::text
      FROM space_overwrites WHERE space_id = ${space} ORDER BY target_type, target_id
    `);
  }

  async setOverwrite(space: string, value: Overwrite) {
    await this.db.execute(sql`
      INSERT INTO space_overwrites (space_id, target_type, target_id, allow, deny)
      VALUES (${space}, ${value.targetType}, ${value.targetId}, ${value.allow}, ${value.deny})
      ON CONFLICT (space_id, target_type, target_id) DO UPDATE SET allow = EXCLUDED.allow, deny = EXCLUDED.deny
    `);
  }

  async deleteOverwrite(
    space: string,
    type: Overwrite['targetType'],
    id: string,
  ) {
    const rows = await this.db.execute(sql`
      DELETE FROM space_overwrites WHERE space_id = ${space} AND target_type = ${type} AND target_id = ${id}
      RETURNING target_id
    `);
    return rows.length > 0;
  }

  tags() {
    return this.db.execute<Tag>(
      sql`SELECT ${tagColumns} FROM tags WHERE group_id = ${this.group} ORDER BY id`,
    );
  }

  async insertTag(value: TagState) {
    return inserted(
      await this.db.execute<Tag>(sql`
      INSERT INTO tags (group_id, name, self_assignable) VALUES (${this.group}, ${value.name}, ${value.selfAssignable})
      RETURNING ${tagColumns}
    `),
    );
  }

  async updateTag(id: string, value: TagState) {
    return inserted(
      await this.db.execute<Tag>(sql`
      UPDATE tags SET name = ${value.name}, self_assignable = ${value.selfAssignable}
      WHERE group_id = ${this.group} AND id = ${id} RETURNING ${tagColumns}
    `),
    );
  }

  async deleteTag(id: string) {
    await this.db.execute(
      sql`DELETE FROM tags WHERE group_id = ${this.group} AND id = ${id}`,
    );
  }

  async memberTags(user: string) {
    const rows = await this.db.execute<{ id: string }>(sql`
      SELECT tag_id AS id FROM member_tags WHERE group_id = ${this.group} AND user_id = ${user}
    `);
    return rows.map((row) => row.id);
  }

  async setMemberTag(user: string, id: string, add: boolean) {
    if (add)
      await this.db.execute(sql`
      INSERT INTO member_tags (group_id, user_id, tag_id) VALUES (${this.group}, ${user}, ${id})
    `);
    else
      await this.db.execute(sql`
      DELETE FROM member_tags WHERE group_id = ${this.group} AND user_id = ${user} AND tag_id = ${id}
    `);
  }

  async account(id: string, lock: boolean) {
    const [row] = await this.db.execute<{
      isPage: boolean;
      schoolId: string | null;
    }>(sql`
      SELECT a.type <> 'personal' AS "isPage", g.school_id AS "schoolId"
      FROM accounts a LEFT JOIN groups g ON g.id = a.group_id
      WHERE a.id = ${id} AND a.status = 'active'
      ${lock ? sql`FOR NO KEY UPDATE OF a` : sql``}
    `);
    return row;
  }

  badges(id: string) {
    return this.db.execute<Badge>(sql`
      SELECT kind, CASE WHEN issuer_group_id IS NULL THEN 'platform' ELSE 'school' END AS issuer,
        to_char(granted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "grantedAt"
      FROM account_badges WHERE account_id = ${id} ORDER BY kind
    `);
  }

  async changeBadge(id: string, kind: BadgeKind, actor: string, add: boolean) {
    const rows = add
      ? await this.db.execute(sql`
          INSERT INTO account_badges (account_id, kind, issuer_group_id, granted_by)
          VALUES (${id}, ${kind}, ${this.group}, ${actor}) ON CONFLICT (account_id, kind) DO NOTHING
          RETURNING account_id
        `)
      : await this.db.execute(sql`
          DELETE FROM account_badges WHERE account_id = ${id} AND kind = ${kind}
            AND (${this.group}::uuid IS NULL OR issuer_group_id = ${this.group}::uuid)
          RETURNING account_id
        `);
    return rows.length > 0;
  }

  async audit(actor: string, entry: AuditEntry) {
    await this.db.execute(sql`
      INSERT INTO group_audit_log (group_id, actor_user_id, action, target_type, target_id, details)
      VALUES (${this.group}, ${actor}, ${entry.action}, ${entry.targetType}, ${entry.targetId}, ${JSON.stringify(entry.details ?? {})}::jsonb)
    `);
  }

  auditLog(cursor: string | null, size: number) {
    return this.db.execute<Audit>(sql`
      SELECT id, actor_user_id AS "actorUserId", action, target_type AS "targetType", target_id AS "targetId", details,
        to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"
      FROM group_audit_log WHERE group_id = ${this.group} AND (${cursor}::uuid IS NULL OR id < ${cursor}::uuid)
      ORDER BY id DESC LIMIT ${size}
    `);
  }
}

export class PgManagement implements ManagementStore {
  private readonly database: ServiceDatabase;

  constructor(database: ServiceDatabase) {
    this.database = database;
  }

  read<T>(
    groupId: string | null,
    run: (session: ManagementSession) => Promise<T>,
  ) {
    return this.database.transaction(async (tx) => {
      await tx.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
      );
      return run(new PgManagementSession(this.database, tx, groupId));
    });
  }

  async transaction<T>(
    groupId: string | null,
    run: (session: ManagementSession) => Promise<T>,
  ) {
    try {
      return await this.database.transaction((tx) =>
        run(new PgManagementSession(this.database, tx, groupId)),
      );
    } catch (error) {
      if (duplicate(error)) throw new GroupFailure('p1.conflict');
      throw error;
    }
  }
}
