import { randomUUID } from 'node:crypto';
import {
  erasureCompletionSubjects,
  messagingSubjects,
  userErasureEnvelope,
} from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { emitMessaging, lockMessagingUser } from './store.js';

export const messagingErasureConsumer = 'messaging-user-erasure';

export async function eraseMessagingUser(db: ServiceDatabase, event: unknown) {
  const {
    event_id: eventId,
    payload: { userId },
  } = userErasureEnvelope.parse(event);
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, messagingErasureConsumer, eventId))) return;
    await lockMessagingUser(tx, userId);
    await tx.execute(
      sql`INSERT INTO erased_messaging_users VALUES (${userId}) ON CONFLICT DO NOTHING`,
    );
    const conversations = await tx.execute<{ id: string }>(sql`
      SELECT c.id FROM conversations c JOIN conversation_members m ON m.conversation_id = c.id
      WHERE m.user_id = ${userId} ORDER BY c.id FOR UPDATE OF c
    `);
    await tx.execute(
      sql`DELETE FROM conversation_members WHERE user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM messaging_user_events WHERE user_id = ${userId}`,
    );
    await tx.execute(sql`DELETE FROM messaging_pts WHERE user_id = ${userId}`);
    await tx.execute(
      sql`UPDATE messaging_user_events SET frame = frame - 'userId' WHERE frame->>'userId' = ${userId}`,
    );
    await tx.execute(
      sql`UPDATE messages SET sender_id = NULL, client_message_id = NULL WHERE sender_id = ${userId}`,
    );
    await tx.execute(sql`UPDATE conversations SET peer_low = NULL, peer_high = NULL
      WHERE ${userId} IN (peer_low, peer_high)`);
    for (const { id } of conversations)
      await emitMessaging(tx, id, messagingSubjects.conversation);
    await enqueue(tx, {
      subject: erasureCompletionSubjects.messaging,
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

export const messagingExport = (userId: string) => ({
  conversations: sql`SELECT conversation_id, state, read_seq, delivered_seq, archived, muted_until
    FROM conversation_members WHERE user_id = ${userId} ORDER BY conversation_id`,
  messages: sql`SELECT id, conversation_id, seq, created_at, kind, body, media_id
    FROM messages WHERE sender_id = ${userId} AND recalled_at IS NULL AND view_once_expires_at IS NULL
    ORDER BY conversation_id, seq`,
});
