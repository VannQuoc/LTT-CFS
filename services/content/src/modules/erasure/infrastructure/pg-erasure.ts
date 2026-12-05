import { randomUUID } from 'node:crypto';
import { erasureCompletionSubjects } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { nilAuthorId } from '../../comments/domain/comment.js';

import { erasureConsumer } from '../application/erasure.js';

export async function eraseUser(
  db: ServiceDatabase,
  userId: string,
  eventId: string,
) {
  // T16 phải bỏ qua hàng đang giữ làm bằng chứng cho hồ sơ mở. T14 xử lý tệp đính kèm.
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, erasureConsumer, eventId))) return;

    // Cùng lệnh xoá vật lý như khi tác giả xoá bài. Trigger dọn reaction theo đích.
    await tx.execute(
      sql`DELETE FROM posts WHERE NOT anonymous AND author_id = ${userId}`,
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
