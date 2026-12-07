import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import { refreshTeacher } from './teachers.js';

export async function maintain(
  db: ServiceDatabase,
  limit: number,
  holdDays: number,
  versionDays: number,
) {
  await db.transaction(async (tx) => {
    const due = await tx.execute<{
      id: string;
    }>(sql`SELECT id FROM teachers WHERE id IN (
      SELECT teacher_id FROM teacher_reviews WHERE NOT visible AND published_at <= now()
    ) ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED`);
    for (const { id } of due) {
      await tx.execute(sql`UPDATE teacher_reviews SET visible = true
        WHERE teacher_id = ${id} AND NOT visible AND published_at <= now()`);
      await refreshTeacher(tx, id);
    }
    const expired = await tx.execute<{ id: string }>(sql`
      SELECT case_id AS id FROM teacher_review_holds
      WHERE closed_at < now() - make_interval(days => ${holdDays}::int)
      ORDER BY closed_at LIMIT ${limit} FOR UPDATE SKIP LOCKED`);
    for (const { id } of expired) {
      await tx.execute(sql`DELETE FROM teacher_reviews r USING teacher_review_holds h
        WHERE h.case_id = ${id} AND r.public_id = h.public_id AND r.hidden
        AND NOT EXISTS (SELECT 1 FROM teacher_review_holds active
          WHERE active.public_id = r.public_id AND active.case_id <> h.case_id
            AND (active.closed_at IS NULL OR active.closed_at >= now() - make_interval(days => ${holdDays}::int)))`);
      await tx.execute(
        sql`DELETE FROM teacher_review_holds WHERE case_id = ${id}`,
      );
    }
    await tx.execute(sql`DELETE FROM teacher_review_versions WHERE (review_id, version) IN (
      SELECT v.review_id, v.version FROM teacher_review_versions v
      JOIN teacher_reviews r ON r.id = v.review_id AND r.version <> v.version
      WHERE v.created_at < now() - make_interval(days => ${versionDays}::int)
      ORDER BY v.created_at LIMIT ${limit} FOR UPDATE OF v SKIP LOCKED
    )`);
  });
}
