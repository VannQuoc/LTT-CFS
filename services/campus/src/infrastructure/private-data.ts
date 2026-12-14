import { randomUUID } from 'node:crypto';
import { erasureCompletionSubjects, userErasureEnvelope } from '@ltt/contracts';
import type { campusRoutes } from '@ltt/contracts';
import { enqueue, recordInbox, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';
import { refreshTeacher } from './teachers.js';

export const campusConsumer = 'campus-events';

export async function withUser<T>(
  db: ServiceDatabase,
  user: string,
  work: (tx: DbSession) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${user}, 0))`,
    );
    const [erased] = await tx.execute(
      sql`SELECT 1 FROM erased_users WHERE user_id = ${user}`,
    );
    requireCampus(!erased, 'p1.invalid_session');
    return work(tx);
  });
}

const itemFields = sql`id, target_type AS type, target_id AS "targetId", label, note, coordinates`;
type ItemDraft = z.output<typeof campusRoutes.addSavedItem.body>;

export function saved(db: ServiceDatabase) {
  const owner = (scope: string, id: string, user: string) =>
    sql`school_id = ${scope} AND id = ${id} AND user_id = ${user}`;
  async function get(
    school: string,
    id: string,
    user: string,
    after: string | undefined,
    limit: number,
  ) {
    const [list] = await db.execute(
      sql`SELECT id, name FROM saved_lists WHERE ${owner(school, id, user)}`,
    );
    requireCampus(list, 'p1.not_found');
    const items = await db.execute(sql`SELECT ${itemFields} FROM saved_items
      WHERE list_id IN (SELECT id FROM saved_lists WHERE ${owner(school, id, user)})
      AND (${after ?? null}::uuid IS NULL OR id > ${after ?? null}::uuid) ORDER BY id LIMIT ${limit}`);
    return { ...list, items };
  }
  function list(
    school: string,
    user: string,
    after: string | undefined,
    limit: number,
  ) {
    return db.execute(sql`SELECT id, name FROM saved_lists WHERE school_id = ${school} AND user_id = ${user}
      AND (${after ?? null}::uuid IS NULL OR id > ${after ?? null}::uuid) ORDER BY id LIMIT ${limit}`);
  }
  async function save(
    tx: DbSession,
    school: string,
    user: string,
    name: string,
    id?: string,
  ) {
    const [row] = await tx.execute(
      id
        ? sql`UPDATE saved_lists SET name = ${name} WHERE ${owner(school, id, user)} RETURNING id, name`
        : sql`INSERT INTO saved_lists (school_id, user_id, name) VALUES (${school}, ${user}, ${name}) RETURNING id, name`,
    );
    requireCampus(row, 'p1.not_found');
    return row;
  }
  async function remove(
    tx: DbSession,
    school: string,
    id: string,
    user: string,
    itemId?: string,
  ) {
    const [row] = await tx.execute(
      itemId
        ? sql`DELETE FROM saved_items WHERE id = ${itemId}
          AND list_id IN (SELECT id FROM saved_lists WHERE ${owner(school, id, user)}) RETURNING id`
        : sql`DELETE FROM saved_lists WHERE ${owner(school, id, user)} RETURNING id`,
    );
    requireCampus(row, 'p1.not_found');
  }
  async function saveItem(
    tx: DbSession,
    school: string,
    id: string,
    user: string,
    draft: ItemDraft,
    itemId?: string,
  ) {
    const [list] = await tx.execute(
      sql`SELECT id FROM saved_lists WHERE ${owner(school, id, user)} FOR UPDATE`,
    );
    requireCampus(list, 'p1.not_found');
    const targetId = draft.type === 'pin' ? null : draft.targetId;
    const label = draft.type === 'pin' ? draft.label : null;
    const coordinates =
      draft.type === 'pin' ? JSON.stringify(draft.coordinates) : null;
    if (draft.type !== 'pin') {
      const table = draft.type === 'teacher' ? sql`teachers` : sql`places`;
      const [target] = await tx.execute(
        sql`SELECT id FROM ${table} WHERE school_id = ${school} AND id = ${targetId}`,
      );
      requireCampus(target, 'p1.not_found');
      if (itemId) {
        const [duplicate] =
          await tx.execute(sql`SELECT id FROM saved_items WHERE list_id = ${id}
          AND target_type = ${draft.type} AND target_id = ${targetId} AND id <> ${itemId}`);
        requireCampus(!duplicate, 'p1.conflict');
      }
    }
    const [row] = await tx.execute(
      itemId
        ? sql`UPDATE saved_items SET target_type = ${draft.type}, target_id = ${targetId}, label = ${label},
          note = ${draft.note ?? null}, coordinates = ${coordinates}::jsonb
          WHERE list_id = ${id} AND id = ${itemId} RETURNING ${itemFields}`
        : sql`INSERT INTO saved_items (list_id, target_type, target_id, label, note, coordinates)
          VALUES (${id}, ${draft.type}, ${targetId}, ${label}, ${draft.note ?? null}, ${coordinates}::jsonb)
          ON CONFLICT (list_id, target_type, target_id) DO UPDATE SET note = excluded.note RETURNING ${itemFields}`,
    );
    requireCampus(row, 'p1.not_found');
    return row;
  }
  return { get, list, save, remove, saveItem };
}

export async function eraseTimetableContributions(tx: DbSession, user: string) {
  await tx.execute(
    sql`DELETE FROM timetable_contributions WHERE user_id = ${user} AND status <> 'approved'`,
  );
  await tx.execute(
    sql`UPDATE timetable_contributions SET user_id = NULL, has_original = false WHERE user_id = ${user}`,
  );
}

export async function eraseUser(db: ServiceDatabase, event: unknown) {
  const {
    event_id,
    payload: { userId: user },
  } = userErasureEnvelope.parse(event);
  await db.transaction(async (tx) => {
    if (!(await recordInbox(tx, campusConsumer, event_id))) return;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${user}, 0))`,
    );
    await tx.execute(
      sql`INSERT INTO erased_users (user_id) VALUES (${user}) ON CONFLICT DO NOTHING`,
    );
    const targets = await tx.execute<{
      id: string;
    }>(sql`SELECT t.id FROM teachers t
      JOIN teacher_review_authorship a ON a.teacher_id = t.id WHERE a.user_id = ${user} ORDER BY t.id FOR UPDATE OF t`);
    await tx.execute(sql`DELETE FROM teacher_reviews USING teacher_review_authorship a
      WHERE a.review_id = teacher_reviews.id AND a.user_id = ${user}`);
    for (const { id } of targets) await refreshTeacher(tx, id);
    await tx.execute(sql`SELECT p.id FROM places p JOIN place_reviews r ON r.place_id=p.id
      WHERE r.user_id=${user} ORDER BY p.id FOR UPDATE OF p`);
    await tx.execute(sql`WITH gone AS (DELETE FROM place_reviews WHERE user_id = ${user} RETURNING place_id, rating)
      UPDATE places SET review_count = review_count - 1, rating_sum = rating_sum - gone.rating
      FROM gone WHERE places.id = gone.place_id`);
    await tx.execute(
      sql`DELETE FROM place_contributions WHERE user_id = ${user} AND status <> 'approved'`,
    );
    await tx.execute(
      sql`UPDATE place_contributions SET user_id = NULL WHERE user_id = ${user}`,
    );
    await tx.execute(sql`DELETE FROM saved_lists WHERE user_id = ${user}`);
    await eraseTimetableContributions(tx, user);
    await tx.execute(
      sql`UPDATE campus_map_audit SET actor_id = NULL WHERE actor_id = ${user}`,
    );
    await enqueue(tx, {
      subject: erasureCompletionSubjects.campus,
      envelope: {
        event_id: randomUUID(),
        entity_id: user,
        version: 1,
        payload: { userId: user },
      },
      trace: {},
    });
  });
}

export const exportProjection = (user: string) => ({
  teacherReviews: sql`SELECT t.school_id, r.public_id AS id, r.teacher_id, r.is_anonymous, r.scores, r.body
    FROM teacher_reviews r JOIN teachers t ON t.id = r.teacher_id
    JOIN teacher_review_authorship a ON a.review_id = r.id WHERE a.user_id = ${user}`,
  placeReviews: sql`SELECT place_id, rating, body FROM place_reviews WHERE user_id = ${user}`,
  contributions: sql`SELECT id, school_id, place_id, draft, status FROM place_contributions WHERE user_id = ${user}`,
  timetableContributions: sql`SELECT id, school_id, class_id, effective_from, lessons, status FROM timetable_contributions WHERE user_id = ${user}`,
  lists: sql`SELECT id, school_id, name FROM saved_lists WHERE user_id = ${user}`,
  items: sql`SELECT i.id, i.list_id, i.target_type, i.target_id, i.label, i.note, i.coordinates
    FROM saved_items i JOIN saved_lists l ON l.id = i.list_id WHERE l.user_id = ${user}`,
});
