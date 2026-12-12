import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { publicTime } from '../domain/privacy.js';
import { requireCampus } from '../application/failure.js';

const teacherFields = sql`id, name, subject, review_count AS "reviewCount", averages,
  (SELECT avg(value::float8) FROM jsonb_each_text(averages)) AS rating`;

export async function refreshTeacher(tx: DbSession, id: string) {
  await tx.execute(sql`
    UPDATE teachers SET
      review_count = (SELECT count(*) FROM teacher_reviews WHERE teacher_id = ${id} AND NOT hidden AND visible),
      averages = COALESCE((SELECT jsonb_object_agg(key, mean) FROM (
        SELECT key, avg(value::numeric) AS mean
        FROM teacher_reviews CROSS JOIN LATERAL jsonb_each_text(scores)
        WHERE teacher_id = ${id} AND NOT hidden AND visible GROUP BY key
      ) totals), '{}'::jsonb)
    WHERE id = ${id}
  `);
}

export function teachers(db: ServiceDatabase) {
  function list(
    school: string,
    query: {
      after?: string | undefined;
      name?: string | undefined;
      subject?: string | undefined;
    },
    limit: number,
  ) {
    return db.execute(sql`
      SELECT ${teacherFields} FROM teachers
      WHERE school_id = ${school}
        AND (${query.after ?? null}::uuid IS NULL OR id > ${query.after ?? null}::uuid)
        AND (${query.name ?? null}::text IS NULL OR strpos(lower(name), lower(${query.name ?? null}::text)) > 0)
        AND (${query.subject ?? null}::text IS NULL OR strpos(lower(subject), lower(${query.subject ?? null}::text)) > 0)
      ORDER BY id LIMIT ${limit}
    `);
  }
  async function save(
    school: string,
    draft: { name: string; subject: string },
    id?: string,
  ) {
    const [row] = await db.execute(
      id
        ? sql`UPDATE teachers SET name = ${draft.name}, subject = ${draft.subject}
          WHERE school_id = ${school} AND id = ${id} RETURNING ${teacherFields}`
        : sql`INSERT INTO teachers (school_id, name, subject)
          VALUES (${school}, ${draft.name}, ${draft.subject}) RETURNING ${teacherFields}`,
    );
    requireCampus(row, 'p1.not_found');
    return row;
  }
  type Review = {
    id: string;
    version: number;
    anonymous: boolean;
    scores: Record<string, number>;
    body: string;
    publishedAt: string | Date;
    mine: boolean;
    namedUserId: string | null;
  };
  const fields = (
    viewer: string,
  ) => sql`r.public_id AS id, r.version, r.is_anonymous AS anonymous, r.scores,
    r.body, r.published_at AS "publishedAt", a.user_id = ${viewer} AS mine,
    CASE WHEN NOT r.is_anonymous THEN a.user_id END AS "namedUserId"`;
  function wire(row: Review, round: number) {
    const { publishedAt, ...review } = row;
    return {
      ...review,
      publishedAt: publicTime(new Date(publishedAt), round),
    };
  }
  async function detail(
    school: string,
    id: string,
    user: string,
    after: string | undefined,
    limit: number,
    round: number,
  ) {
    return db.transaction(async (tx) => {
      const [teacher] = await tx.execute(
        sql`SELECT ${teacherFields} FROM teachers WHERE school_id = ${school} AND id = ${id} FOR SHARE`,
      );
      requireCampus(teacher, 'p1.not_found');
      const rows = await tx.execute<Review>(sql`
        SELECT ${fields(user)} FROM teacher_reviews r JOIN teacher_review_authorship a ON a.review_id = r.id
        WHERE r.teacher_id = ${id} AND NOT r.hidden AND r.visible
          AND (${after ?? null}::uuid IS NULL OR r.public_id > ${after ?? null}::uuid)
        ORDER BY r.public_id LIMIT ${limit}
      `);
      const [mine] = await tx.execute<Review>(sql`
        SELECT ${fields(user)} FROM teacher_reviews r JOIN teacher_review_authorship a ON a.review_id = r.id
        WHERE r.teacher_id = ${id} AND a.user_id = ${user} AND NOT r.hidden
      `);
      return {
        ...teacher,
        reviews: rows.map((row) => wire(row, round)),
        myReview: mine ? wire(mine, round) : null,
      };
    });
  }
  async function review(
    tx: DbSession,
    school: string,
    id: string,
    user: string,
    draft: {
      anonymous: boolean;
      scores: Record<string, number>;
      body: string;
    },
    publishedAt: Date,
    round: number,
  ) {
    const [teacher] = await tx.execute(
      sql`SELECT id FROM teachers WHERE school_id = ${school} AND id = ${id} FOR UPDATE`,
    );
    requireCampus(teacher, 'p1.not_found');
    const [current] = await tx.execute<{
      id: string;
      anonymous: boolean;
      hidden: boolean;
    }>(sql`
      SELECT r.id, r.is_anonymous AS anonymous, r.hidden
      FROM teacher_reviews r JOIN teacher_review_authorship a ON a.review_id = r.id
      WHERE r.teacher_id = ${id} AND a.user_id = ${user}
    `);
    requireCampus(
      !current || (!current.hidden && current.anonymous === draft.anonymous),
      'p1.conflict',
    );
    const [saved] = await tx.execute<{ internalId: string }>(
      current
        ? sql`UPDATE teacher_reviews SET scores = ${JSON.stringify(draft.scores)}::jsonb,
            body = ${draft.body}, version = version + 1 WHERE id = ${current.id}
            RETURNING id AS "internalId"`
        : sql`INSERT INTO teacher_reviews (teacher_id, is_anonymous, scores, body, published_at, visible)
            VALUES (${id}, ${draft.anonymous}, ${JSON.stringify(draft.scores)}::jsonb,
              ${draft.body}, ${publishedAt.toISOString()}::timestamptz, ${publishedAt.toISOString()}::timestamptz <= clock_timestamp()) RETURNING id AS "internalId"`,
    );
    requireCampus(saved, 'p1.unavailable');
    if (!current)
      await tx.execute(sql`INSERT INTO teacher_review_authorship (teacher_id, review_id, user_id)
      VALUES (${id}, ${saved.internalId}, ${user})`);
    await tx.execute(sql`INSERT INTO teacher_review_versions (review_id, version, body)
      SELECT id, version, body FROM teacher_reviews WHERE id = ${saved.internalId}`);
    await refreshTeacher(tx, id);
    const [result] =
      await tx.execute<Review>(sql`SELECT ${fields(user)} FROM teacher_reviews r
      JOIN teacher_review_authorship a ON a.review_id = r.id WHERE r.id = ${saved.internalId}`);
    requireCampus(result, 'p1.unavailable');
    return wire(result, round);
  }
  return { list, save, detail, review };
}
