import { randomUUID } from 'node:crypto';
import { lockSignupSchoolUser } from './signup-school-lock.js';
import {
  activityEvent,
  communityActivitySubjects,
  hasPermission,
  permissionBit,
  settingsRegistry,
} from '@ltt/contracts';
import type { SettingValue } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { GroupFailure } from '../application/group-failure.js';
import { effectivePermissions } from '../../permissions/application/permissions.js';
import { hashInviteCode, newInviteCode } from './invite-code.js';
import { PgPermissionSnapshots } from '../../permissions/infrastructure/pg-permissions.js';
import {
  announcementPermissions,
  compileRolePreset,
  defaultSpaces,
} from '../domain/default-roles.js';
import type {
  Group,
  GroupDiscovery,
  GroupReader,
  GroupPermission,
  CreatedInvite,
  InviteItem,
  GroupStore,
  GroupTransaction,
  Invite,
  JoinRequest,
  Membership,
  NewGroupRow,
  Space,
} from '../application/group-store.js';

type SpaceNames = SettingValue<'community.group.spaceNames'>;
type RolePresets = SettingValue<'community.group.rolePresets'>;
const defaultTemplate = () => ({
  names: settingsRegistry['community.group.spaceNames'].default,
  roles: settingsRegistry['community.group.rolePresets'].default,
});
type GroupTemplate = () => {
  names: SpaceNames;
  roles: RolePresets;
  discovery?: GroupDiscovery;
};
const announcementPosting = announcementPermissions.reduce(
  (bits, name) => bits | permissionBit[name],
  0n,
);

const groupColumns = sql`id, type, name, school_id AS "schoolId", parent_id AS "parentId",
  academic_year AS "academicYear", status, owner_user_id AS "ownerUserId",
  discoverability, join_policy AS "joinPolicy"`;
const requestColumns = sql`id, user_id AS "userId", to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;
const inviteColumns = sql`id, created_by AS "createdBy", uses, max_uses AS "maxUses",
  to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt"`;
const usableInvite = sql`revoked_at IS NULL AND expires_at > clock_timestamp() AND uses < max_uses`;

function invalidHierarchy(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === '23514') return true;
  return 'cause' in error && invalidHierarchy(error.cause);
}

export class PgGroupSession implements GroupTransaction {
  private readonly snapshots: PgPermissionSnapshots;

  private readonly db: DbSession;
  private readonly template: GroupTemplate;
  private readonly joined: (
    tx: DbSession,
    user: string,
    group: string,
  ) => Promise<void>;

  constructor(
    database: ServiceDatabase,
    db: DbSession,
    template = defaultTemplate,
    joined: (
      tx: DbSession,
      user: string,
      group: string,
    ) => Promise<void> = async () => {},
  ) {
    this.db = db;
    this.snapshots = new PgPermissionSnapshots(database, db);
    this.template = template;
    this.joined = joined;
  }

  permissions(actor: string, groupId: string, spaceId?: string) {
    return effectivePermissions(this.snapshots, actor, groupId, spaceId);
  }

  async hasPermission(actor: string, groupId: string, flag: GroupPermission) {
    return hasPermission((await this.permissions(actor, groupId)) ?? 0n, flag);
  }

  async findGroup(id: string) {
    const [group] = await this.db.execute<Group>(sql`
      SELECT ${groupColumns} FROM groups WHERE id = ${id}
    `);
    return group;
  }

  async lockGroup(id: string) {
    // Luôn khóa nhóm trước đơn và lời mời. Khoá này vẫn cho phép kiểm tra khóa ngoại.
    const [group] = await this.db.execute<Group>(sql`
      SELECT ${groupColumns} FROM groups WHERE id = ${id} FOR NO KEY UPDATE
    `);
    return group;
  }

  async lockSchool(id: string) {
    await this.db.execute(
      sql`SELECT id FROM groups WHERE id = ${id} FOR SHARE`,
    );
  }

  async insertGroup(input: NewGroupRow) {
    const { type, parentId, schoolId, name, academicYear, ownerUserId } = input;
    const template = this.template();
    const discovery = type === 'school' ? undefined : template.discovery;
    const [group] = await this.db.execute<Group>(sql`
      INSERT INTO groups (type, parent_id, school_id, name, academic_year, owner_user_id, discoverability, join_policy)
      VALUES (${type}, ${parentId}, ${schoolId}, ${name}, ${academicYear}, ${ownerUserId},
        ${discovery?.discoverability ?? null}, ${discovery?.joinPolicy ?? null})
      RETURNING ${groupColumns}
    `);
    if (!group) throw new Error('Thiếu nhóm sau khi tạo.');

    const roles = compileRolePreset(template.roles[type], permissionBit);
    const insertedRoles = await this.db.execute<{
      id: string;
      position: number;
    }>(sql`
      INSERT INTO roles (group_id, name, position, permissions, is_everyone)
      VALUES ${sql.join(
        roles.map(
          (role) => sql`
        (${group.id}, ${role.name}, ${role.position}, ${role.permissions.toString()}, ${role.position === 0})
      `,
        ),
        sql`, `,
      )}
      RETURNING id, position
    `);
    const names = template.names;
    const spaces = await this.db.execute<{ id: string; kind: string }>(sql`
      INSERT INTO spaces (group_id, kind, name, position)
      VALUES ${sql.join(
        defaultSpaces.map(
          (kind, position) => sql`
        (${group.id}, ${kind}, ${names[kind]}, ${position})
      `,
        ),
        sql`, `,
      )}
      RETURNING id, kind
    `);
    const announcements = spaces.find(
      (space) => space.kind === 'announcements',
    )!;
    const posting = announcementPosting.toString();
    const overwritePositions = new Set<number>(
      roles.filter((role) => role.announcements).map((role) => role.position),
    );
    const overwrites = insertedRoles.filter(
      ({ position }) => position === 0 || overwritePositions.has(position),
    );
    await this.db.execute(sql`
      INSERT INTO space_overwrites (space_id, target_type, target_id, allow, deny)
      VALUES ${sql.join(
        overwrites.map(
          ({ id, position }) => sql`
        (${announcements.id}, 'role', ${id}, ${position === 0 ? '0' : posting}, ${position === 0 ? posting : '0'})
      `,
        ),
        sql`, `,
      )}
    `);
    if (ownerUserId) await this.addMember(group.id, ownerUserId);
    return group;
  }

  async membership(
    groupId: string,
    userId: string,
  ): Promise<Membership | null> {
    const [row] = await this.db.execute<Membership>(sql`
      SELECT m.status, COALESCE(assigned.roles, '[]'::json) AS roles
      FROM memberships m
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object('id', r.id, 'name', r.name, 'position', r.position)
          ORDER BY r.position) AS roles
        FROM member_roles mr JOIN roles r ON r.id = mr.role_id AND r.group_id = mr.group_id
        WHERE mr.group_id = m.group_id AND mr.user_id = m.user_id
      ) assigned ON true
      WHERE m.group_id = ${groupId} AND m.user_id = ${userId}
    `);
    return row ?? null;
  }

  spaces(groupId: string) {
    return this.db.execute<Space>(sql`
      SELECT id, kind, name, position FROM spaces WHERE group_id = ${groupId}
      ORDER BY position, id
    `);
  }

  async addMember(groupId: string, userId: string) {
    await lockSignupSchoolUser(this.db, userId);
    const [inserted] = await this.db.execute(sql`
      INSERT INTO memberships (group_id, user_id) VALUES (${groupId}, ${userId})
      ON CONFLICT (group_id, user_id) DO NOTHING RETURNING user_id
    `);
    if (inserted) {
      await this.joined(this.db, userId, groupId);
      return true;
    }
    const [existing] = await this.db.execute<{
      status: Membership['status'];
    }>(sql`
      SELECT status FROM memberships WHERE group_id = ${groupId} AND user_id = ${userId}
      FOR UPDATE
    `);
    if (existing?.status === 'active')
      await this.joined(this.db, userId, groupId);
    return existing?.status === 'active';
  }

  async setDiscovery(
    id: string,
    { discoverability, joinPolicy }: GroupDiscovery,
  ) {
    const [group] = await this.db.execute<Group>(sql`
      UPDATE groups SET discoverability = ${discoverability}, join_policy = ${joinPolicy}
      WHERE id = ${id} RETURNING ${groupColumns}
    `);
    if (!group) throw new Error('Thiếu nhóm sau khi cập nhật.');
    return group;
  }

  async removeMember(groupId: string, userId: string) {
    await this.db.execute(sql`
      DELETE FROM memberships WHERE group_id = ${groupId} AND user_id = ${userId}
    `);
  }

  async pending(groupId: string, userId: string) {
    const [request] = await this.db.execute(sql`
      SELECT id FROM join_requests WHERE group_id = ${groupId} AND user_id = ${userId} AND status = 'pending'
    `);
    return Boolean(request);
  }

  async addRequest(groupId: string, userId: string) {
    await this.db.execute(sql`
      INSERT INTO join_requests (group_id, user_id) VALUES (${groupId}, ${userId})
      ON CONFLICT (group_id, user_id) WHERE status = 'pending' DO NOTHING
    `);
  }

  async cancelRequest(groupId: string, userId: string) {
    const [request] = await this.db.execute(sql`
      UPDATE join_requests SET status = 'cancelled', decided_at = clock_timestamp(), decided_by = ${userId}
      WHERE group_id = ${groupId} AND user_id = ${userId} AND status = 'pending' RETURNING id
    `);
    return Boolean(request);
  }

  async rejectedSince(
    groupId: string,
    userId: string,
    since: Date,
    limit: number,
  ) {
    const rows = await this.db.execute(sql`
      SELECT 1 FROM join_requests WHERE group_id = ${groupId} AND user_id = ${userId}
        AND status = 'rejected' AND decided_at > ${since.toISOString()} LIMIT ${limit}
    `);
    return rows.length;
  }

  async pendingRequests(
    groupId: string,
    cursor: string | undefined,
    limit: number,
  ) {
    return this.db.execute<Omit<JoinRequest, 'status'>>(sql`
      SELECT ${requestColumns} FROM join_requests WHERE group_id = ${groupId} AND status = 'pending'
      ${cursor === undefined ? sql`` : sql`AND id > ${cursor}`}
      ORDER BY id LIMIT ${limit}
    `);
  }

  async requestGroup(id: string) {
    const [row] = await this.db.execute<{ groupId: string }>(sql`
      SELECT group_id AS "groupId" FROM join_requests WHERE id = ${id}
    `);
    return row?.groupId;
  }

  async lockRequest(id: string) {
    const [row] = await this.db.execute<JoinRequest>(sql`
      SELECT ${requestColumns}, status FROM join_requests WHERE id = ${id} FOR UPDATE
    `);
    return row;
  }

  async decideRequest(
    id: string,
    status: 'approved' | 'rejected',
    actor: string,
  ) {
    const [decided] = await this.db.execute<{
      user_id: string;
      group_id: string;
    }>(sql`
      UPDATE join_requests SET status = ${status}, decided_at = clock_timestamp(), decided_by = ${actor}
      WHERE id = ${id} AND status = 'pending'
      RETURNING user_id, group_id
    `);
    if (decided && decided.user_id !== actor) {
      const subject =
        status === 'approved'
          ? communityActivitySubjects.join_approved
          : communityActivitySubjects.join_rejected;
      await enqueue(
        this.db,
        activityEvent(randomUUID(), subject, {
          id: decided.group_id,
          actorId: actor,
          recipientId: decided.user_id,
        }),
      );
    }
  }

  async addInvite(
    groupId: string,
    actor: string,
    maxUses: number,
    hours: number,
  ) {
    const code = newInviteCode();
    const [row] = await this.db.execute<Omit<CreatedInvite, 'code'>>(sql`
      INSERT INTO invites (group_id, created_by, code_hash, max_uses, expires_at)
      VALUES (${groupId}, ${actor}, ${hashInviteCode(code)}, ${maxUses}, clock_timestamp() + make_interval(hours => ${hours}))
      ON CONFLICT (code_hash) DO NOTHING
      RETURNING id, to_char(expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "expiresAt", max_uses AS "maxUses"
    `);
    return row && { ...row, code };
  }

  async activeInvites(groupId: string) {
    return this.db.execute<InviteItem>(sql`
      SELECT ${inviteColumns} FROM invites WHERE group_id = ${groupId} AND ${usableInvite} ORDER BY id
    `);
  }

  async inviteGroup(code: string) {
    const [row] = await this.db.execute<{ groupId: string }>(sql`
      SELECT group_id AS "groupId" FROM invites WHERE code_hash = ${hashInviteCode(code)}
    `);
    return row?.groupId;
  }

  async lockInvite(code: string) {
    const [row] = await this.db.execute<Invite>(sql`
      SELECT id, (${usableInvite}) AS usable
      FROM invites WHERE code_hash = ${hashInviteCode(code)} FOR UPDATE
    `);
    return row;
  }

  async inviteCreator(groupId: string, id: string) {
    const [row] = await this.db.execute<{ createdBy: string }>(sql`
      SELECT created_by AS "createdBy" FROM invites WHERE group_id = ${groupId} AND id = ${id} FOR UPDATE
    `);
    return row?.createdBy;
  }

  async revokeInvite(groupId: string, id: string) {
    await this.db.execute(sql`
      UPDATE invites SET revoked_at = clock_timestamp()
      WHERE group_id = ${groupId} AND id = ${id} AND revoked_at IS NULL
    `);
  }

  async consumeInvite(id: string) {
    const [row] = await this.db.execute(sql`
      UPDATE invites SET uses = uses + 1 WHERE id = ${id} AND ${usableInvite} RETURNING id
    `);
    if (!row) throw new GroupFailure('p1.not_found');
  }

  async transferOwner(groupId: string, userId: string) {
    const [member] = await this.db.execute(sql`
      SELECT 1 FROM memberships WHERE group_id = ${groupId} AND user_id = ${userId}
        AND status = 'active' AND (timeout_until IS NULL OR timeout_until <= clock_timestamp()) FOR UPDATE
    `);
    if (!member) return false;
    await this.db.execute(
      sql`UPDATE groups SET owner_user_id = ${userId} WHERE id = ${groupId}`,
    );
    return true;
  }
}

export class PgGroups implements GroupStore {
  private readonly db: ServiceDatabase;
  private readonly template: GroupTemplate;
  private readonly joined: (
    tx: DbSession,
    user: string,
    group: string,
  ) => Promise<void>;

  constructor(
    db: ServiceDatabase,
    template = defaultTemplate,
    joined: (
      tx: DbSession,
      user: string,
      group: string,
    ) => Promise<void> = async () => {},
  ) {
    this.db = db;
    this.template = template;
    this.joined = joined;
  }

  read<T>(run: (reader: GroupReader) => Promise<T>) {
    return this.db.transaction(async (session) => {
      await session.execute(
        sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
      );
      return run(
        new PgGroupSession(this.db, session, this.template, this.joined),
      );
    });
  }

  async transaction<T>(run: (tx: GroupTransaction) => Promise<T>) {
    try {
      return await this.db.transaction((session) =>
        run(new PgGroupSession(this.db, session, this.template, this.joined)),
      );
    } catch (error) {
      if (invalidHierarchy(error)) throw new GroupFailure('p1.invalid_request');
      throw error;
    }
  }
}
