import { messagingSubjects, realtimeUpdate } from '@ltt/contracts';
import type { messagingEventPayload } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';

const topics = new Map<string, string>([
  [messagingSubjects.sent, 'msg.new'],
  [messagingSubjects.recalled, 'msg.recalled'],
  [messagingSubjects.receipt, 'receipt'],
  [messagingSubjects.conversation, 'conversation'],
]);

export async function appendRealtime(
  tx: DbSession,
  eventId: string,
  subject: string,
  payload: z.output<typeof messagingEventPayload>,
) {
  const type = topics.get(subject);
  if (!type) return;
  const { conversationId, userId } = payload;
  const {
    mediaId: _mediaId,
    expiresAt: _expiresAt,
    userId: subjectUser,
    ...reference
  } = payload;
  const frame = {
    type,
    ...reference,
    ...(type !== 'msg.new' && subjectUser && { userId: subjectUser }),
  };
  await tx.execute(sql`
    WITH counters AS (
      INSERT INTO messaging_pts (user_id, pts)
      SELECT m.user_id, 1 FROM conversation_members m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.conversation_id = ${conversationId} AND (
        m.state IN ('active', 'outgoing') OR (m.state = 'incoming' AND (c.type = 'direct' OR ${type} = 'conversation'))
        OR (${type} = 'conversation' AND m.user_id = ${userId ?? null})
      ) ORDER BY m.user_id
      ON CONFLICT (user_id) DO UPDATE SET pts = messaging_pts.pts + 1
      RETURNING user_id, pts
    )
    INSERT INTO messaging_user_events (user_id, pts, event_id, conversation_id, frame)
    SELECT user_id, pts, ${eventId}, ${conversationId}, ${JSON.stringify(frame)}::jsonb FROM counters
  `);
}

export async function realtimeAudience(db: DbSession, eventId: string) {
  const rows = await db.execute<{
    userId: string;
    pts: string;
    frame: object;
  }>(sql`
    SELECT e.user_id AS "userId", e.pts, e.frame FROM messaging_user_events e
    JOIN conversation_members m USING (conversation_id, user_id)
    WHERE e.event_id = ${eventId} AND (m.state NOT IN ('left','rejected') OR e.frame->>'type' = 'conversation')
  `);
  return {
    items: rows.map(({ userId, pts, frame }) => ({
      userId,
      update: realtimeUpdate.parse({ ...frame, pts: Number(pts) }),
    })),
  };
}

export function realtimeChanges(
  db: ServiceDatabase,
  actor: string,
  since: number,
  size: number,
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`,
    );
    const [head] = await tx.execute<{ pts: string }>(
      sql`SELECT pts FROM messaging_pts WHERE user_id = ${actor}`,
    );
    const latest = Number(head?.pts ?? 0);
    const rows = await tx.execute<{
      pts: string;
      frame: object;
      visible: boolean;
    }>(sql`
      SELECT e.pts, e.frame, (m.user_id IS NOT NULL AND (m.state NOT IN ('left','rejected') OR e.frame->>'type' = 'conversation')) AS visible
      FROM messaging_user_events e LEFT JOIN conversation_members m USING (conversation_id, user_id)
      WHERE e.user_id = ${actor} AND e.pts > ${since} ORDER BY e.pts LIMIT ${size + 1}
    `);
    const reset =
      since > latest ||
      (since < latest &&
        (rows.length === 0 ||
          rows.some(
            (row, index) =>
              !row.visible || Number(row.pts) !== since + index + 1,
          )));
    if (reset) return { items: [], pts: latest, more: false, reset };
    const items = rows
      .slice(0, size)
      .map(({ pts, frame }) =>
        realtimeUpdate.parse({ ...frame, pts: Number(pts) }),
      );
    return {
      items,
      pts: items.at(-1)?.pts ?? since,
      more: rows.length > size,
      reset,
    };
  });
}
