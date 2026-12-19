import {
  eventEnvelope,
  identitySignupSchoolGrant,
  studentVerifiedPayload,
} from '@ltt/contracts';
import { recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';

import type { Academics } from './academic.js';
import { lockSignupSchoolUser } from './signup-school-lock.js';

export const signupSchoolConsumer = 'community-signup-school';

export { lockSignupSchoolUser } from './signup-school-lock.js';

export async function grantSignupSchool(
  db: ServiceDatabase,
  event: unknown,
  academics?: Academics,
) {
  const academic = eventEnvelope
    .extend({ payload: studentVerifiedPayload })
    .safeParse(event);
  if (academic.success) {
    if (academic.data.entity_id !== academic.data.payload.userId)
      throw new Error('Sai định danh học sinh.');
    await db.transaction(async (tx) => {
      if (
        !(await recordInbox(tx, signupSchoolConsumer, academic.data.event_id))
      )
        return;
      await academics?.remember(
        tx,
        academic.data.payload.userId,
        academic.data.payload.academic,
      );
    });
    return;
  }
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
    await academics?.sync(tx, userId);
  });
}
