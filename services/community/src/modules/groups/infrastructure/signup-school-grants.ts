import { eventEnvelope, identitySignupSchoolGrant } from '@ltt/contracts';
import { recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';

export const signupSchoolConsumer = 'community-signup-school';

export function lockSignupSchoolUser(tx: DbSession, userId: string) {
  return tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${'community.signup-school:' + userId}, 0))`,
  );
}

export async function grantSignupSchool(db: ServiceDatabase, event: unknown) {
  const {
    event_id: eventId,
    entity_id: entityId,
    payload,
  } = eventEnvelope.extend({ payload: identitySignupSchoolGrant }).parse(event);
  const { userId, schoolId, issuerId } = payload;
  if (entityId !== userId)
    throw new Error('Sai định danh cấp tư cách thành viên.');
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, signupSchoolConsumer, eventId))) return;
    await lockSignupSchoolUser(tx, userId);
    const [school] = await tx.execute(sql`
      SELECT id FROM groups WHERE id = ${schoolId} AND type = 'school' AND status = 'active'
      FOR NO KEY UPDATE
    `);
    if (!school) return;
    const [granted] = await tx.execute(sql`
      INSERT INTO memberships (group_id, user_id)
      SELECT ${schoolId}, ${userId}
      WHERE EXISTS (
        SELECT 1 FROM memberships WHERE group_id = ${schoolId}
          AND user_id = ${issuerId} AND status = 'active'
      )
      AND NOT EXISTS (SELECT 1 FROM erased_signup_users WHERE user_id = ${userId})
      ON CONFLICT (group_id, user_id) DO NOTHING RETURNING user_id
    `);
    if (granted)
      await tx.execute(sql`
      UPDATE join_requests SET status = 'approved', decided_at = clock_timestamp()
      WHERE group_id = ${schoolId} AND user_id = ${userId} AND status = 'pending'
    `);
  });
}
