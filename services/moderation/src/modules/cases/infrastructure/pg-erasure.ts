import { randomUUID } from 'node:crypto';
import { erasureCompletionSubjects, userErasureEnvelope } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';

export const moderationErasureConsumer = 'moderation-user-erasure';

export async function eraseReporter(db: ServiceDatabase, event: unknown) {
  const {
    event_id: eventId,
    payload: { userId },
  } = userErasureEnvelope.parse(event);
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, moderationErasureConsumer, eventId))) return;

    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`,
    );
    await tx.execute(
      sql`INSERT INTO erased_reporters VALUES (${userId}) ON CONFLICT DO NOTHING`,
    );
    await tx.execute(sql`
      UPDATE reports SET reporter_id = NULL, note = NULL, rule_id = NULL WHERE reporter_id = ${userId}
    `);
    await tx.execute(
      sql`UPDATE appeals SET user_id = NULL, body = NULL WHERE user_id = ${userId}`,
    );
    await enqueue(tx, {
      subject: erasureCompletionSubjects.moderation,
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
