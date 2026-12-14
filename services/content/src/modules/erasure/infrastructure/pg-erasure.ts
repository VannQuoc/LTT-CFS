import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  contentActivitySubjects,
  erasureCompletionSubjects,
} from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { nilAuthorId } from '../../comments/domain/comment.js';

import { lockMentionRecipient } from '../../mentions/infrastructure/mentions.js';
import { erasureConsumer } from '../application/erasure.js';

export async function eraseUser(
  db: ServiceDatabase,
  userId: string,
  eventId: string,
) {
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, erasureConsumer, eventId))) return;

    const posts = await tx.execute<{
      id: string;
    }>(sql`SELECT id FROM posts WHERE NOT anonymous AND author_account_id IS NULL AND author_id = ${userId}
      ORDER BY id FOR UPDATE`);
    for (const { id } of posts)
      await enqueue(
        tx,
        activityEvent(randomUUID(), contentActivitySubjects.post_deleted, {
          id,
        }),
      );
    await tx.execute(sql`
      UPDATE posts p SET erased_at = now(), author_id = ${nilAuthorId},
        author_display_name = 'Người dùng đã xoá', body = 'Bài viết không còn tồn tại',
        status = 'hidden', hidden_at = now(), hidden_by = ${nilAuthorId}
      WHERE NOT p.anonymous AND p.author_account_id IS NULL AND p.author_id = ${userId}
        AND EXISTS (SELECT 1 FROM content_holds h WHERE h.post_id = p.id)
    `);
    await tx.execute(sql`
      DELETE FROM posts p WHERE NOT p.anonymous AND p.author_account_id IS NULL AND p.author_id = ${userId}
        AND NOT EXISTS (SELECT 1 FROM content_holds h WHERE h.post_id = p.id)
    `);
    await tx.execute(
      sql`UPDATE posts SET actor_user_id = NULL WHERE actor_user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM anonymous_authorship WHERE user_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM confession_aliases WHERE user_id = ${userId}`,
    );
    await tx.execute(sql`
      UPDATE comments SET author_id = ${nilAuthorId}, author_display_name = 'Người dùng đã xoá'
      WHERE NOT anonymous AND author_id = ${userId}
    `);
    await tx.execute(
      sql`UPDATE posts SET hidden_by = ${nilAuthorId} WHERE hidden_by = ${userId}`,
    );
    await tx.execute(
      sql`UPDATE comments SET hidden_by = ${nilAuthorId} WHERE hidden_by = ${userId}`,
    );
    await tx.execute(sql`DELETE FROM reactions WHERE user_id = ${userId}`);
    await lockMentionRecipient(tx, userId);
    await tx.execute(sql`DELETE FROM saved_posts WHERE user_id = ${userId}`);
    await tx.execute(
      sql`DELETE FROM story_viewers WHERE viewer_id = ${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM story_close_friends WHERE owner_user_id = ${userId} OR viewer_user_id = ${userId}`,
    );
    await tx.execute(
      sql`INSERT INTO erased_mention_recipients (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`,
    );
    await tx.execute(
      sql`DELETE FROM viewer_audiences WHERE user_id = ${userId}`,
    );
    await tx.execute(sql`
      UPDATE viewer_audiences SET blocked_user_ids = array_remove(blocked_user_ids, ${userId}::uuid)
      WHERE ${userId} = ANY(blocked_user_ids)
    `);
    await tx.execute(
      sql`DELETE FROM content_mentions WHERE user_id = ${userId}`,
    );
    await enqueue(tx, {
      subject: erasureCompletionSubjects.content,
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
