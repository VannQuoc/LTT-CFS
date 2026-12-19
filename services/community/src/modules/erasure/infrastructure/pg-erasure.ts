import { randomUUID } from 'node:crypto';
import {
  erasureCompletionSubjects,
  permissionBit,
  userErasureEnvelope,
} from '@ltt/contracts';
import type { EventEnvelope } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { lockSignupSchoolUser } from '../../groups/infrastructure/signup-school-grants.js';

export const erasureConsumer = 'community-user-erasure';
const systemActor = '00000000-0000-0000-0000-000000000000';

async function transferGroups(tx: DbSession, userId: string) {
  // Khoá cả trường và nhóm con theo cùng thứ tự khi nhiều tài khoản bị xoá đồng thời.
  await tx.execute(sql`
    SELECT id FROM groups WHERE id IN (
      SELECT id FROM groups WHERE owner_user_id = ${userId}
      UNION
      SELECT school_id FROM groups WHERE owner_user_id = ${userId}
    ) ORDER BY id FOR UPDATE
  `);
  const groups = await tx.execute<{
    id: string;
    school_owner: string | null;
  }>(sql`
    SELECT g.id, school.owner_user_id AS school_owner
    FROM groups g JOIN groups school ON school.id = g.school_id
    WHERE g.owner_user_id = ${userId} ORDER BY g.id
  `);
  for (const group of groups) {
    const [admin] = await tx.execute<{ user_id: string }>(sql`
      SELECT m.user_id FROM memberships m
      JOIN member_roles mr USING (group_id, user_id)
      JOIN roles r ON r.group_id = mr.group_id AND r.id = mr.role_id
      WHERE m.group_id = ${group.id} AND m.user_id <> ${userId} AND m.status = 'active'
        AND (r.permissions & ${permissionBit.ADMINISTRATOR.toString()}::bigint) <> 0
      ORDER BY r.position DESC, m.joined_at, m.user_id LIMIT 1
    `);
    let owner = admin?.user_id ?? null;
    if (!owner && group.school_owner && group.school_owner !== userId) {
      // Chủ trường đã xoá được gỡ khỏi nhóm trường trong cùng giao dịch xoá.
      const [eligible] = await tx.execute(sql`
        SELECT 1 WHERE NOT EXISTS (
          SELECT 1 FROM memberships WHERE group_id = ${group.id}
            AND user_id = ${group.school_owner}
            AND (status <> 'active' OR timeout_until > clock_timestamp())
        ) AND NOT EXISTS (
          SELECT 1 FROM accounts WHERE user_id = ${group.school_owner} AND status <> 'active'
        )
      `);
      if (eligible) {
        owner = group.school_owner;
        await tx.execute(sql`
          INSERT INTO memberships (group_id, user_id) VALUES (${group.id}, ${owner})
          ON CONFLICT (group_id, user_id) DO NOTHING
        `);
      }
    }
    await tx.execute(
      sql`UPDATE groups SET owner_user_id = ${owner} WHERE id = ${group.id}`,
    );
    await tx.execute(sql`
      INSERT INTO group_audit_log (group_id, actor_user_id, action, target_type, target_id, details)
      VALUES (${group.id}, ${systemActor}, 'owner_transferred_on_erasure', 'member', ${userId},
        jsonb_build_object('ownerUserId', ${owner}::uuid))
    `);
  }
}

async function transferPages(tx: DbSession, userId: string) {
  // Các thao tác quản lý trang cũng khoá tài khoản trang trước khi sửa người quản lý.
  await tx.execute(sql`
    SELECT a.id FROM accounts a JOIN account_managers m ON m.account_id = a.id
    WHERE m.user_id = ${userId} ORDER BY a.id FOR UPDATE OF a
  `);
  const removed = await tx.execute<{ account_id: string; role: string }>(sql`
    DELETE FROM account_managers WHERE user_id = ${userId} RETURNING account_id, role
  `);
  for (const { account_id: page, role } of removed) {
    if (role !== 'owner') continue;
    await tx.execute(sql`
      UPDATE account_managers SET role = 'owner'
      WHERE account_id = ${page} AND user_id = (
        SELECT user_id FROM account_managers WHERE account_id = ${page}
        ORDER BY added_at, user_id LIMIT 1
      )
    `);
  }
}

export async function eraseUser(db: ServiceDatabase, event: EventEnvelope) {
  const {
    event_id,
    payload: { userId },
  } = userErasureEnvelope.parse(event);
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, erasureConsumer, event_id))) return;
    await lockSignupSchoolUser(tx, userId);
    await tx.execute(
      sql`INSERT INTO erased_signup_users VALUES (${userId}) ON CONFLICT DO NOTHING`,
    );
    await transferGroups(tx, userId);
    await transferPages(tx, userId);
    await tx.execute(sql`DELETE FROM accounts WHERE user_id = ${userId}`);
    await tx.execute(sql`DELETE FROM memberships WHERE user_id = ${userId}`);
    await tx.execute(
      sql`DELETE FROM student_profiles WHERE user_id = ${userId}`,
    );
    await tx.execute(sql`DELETE FROM join_requests WHERE user_id = ${userId}`);
    await tx.execute(
      sql`UPDATE join_requests SET decided_by = NULL WHERE decided_by = ${userId}`,
    );
    await tx.execute(
      sql`UPDATE account_badges SET granted_by = ${systemActor} WHERE granted_by = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM follows WHERE follower_user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM friend_requests WHERE ${userId} IN (from_user_id, to_user_id)`,
    );
    await tx.execute(
      sql`DELETE FROM friendships WHERE ${userId} IN (user_low, user_high)`,
    );
    await tx.execute(
      sql`DELETE FROM blocks WHERE ${userId} IN (blocker_user_id, blocked_user_id)`,
    );
    await tx.execute(sql`DELETE FROM mutes WHERE muter_user_id = ${userId}`);
    await tx.execute(sql`
      UPDATE invites SET revoked_at = clock_timestamp() WHERE created_by = ${userId}
        AND revoked_at IS NULL AND expires_at > clock_timestamp() AND uses < max_uses
    `);
    await enqueue(tx, {
      subject: erasureCompletionSubjects.community,
      envelope: {
        event_id: randomUUID(),
        entity_id: userId,
        version: 1,
        payload: { userId },
      },
      trace: {},
    });
  });
}
