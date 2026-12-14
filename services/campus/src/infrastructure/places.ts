import { randomUUID } from 'node:crypto';
import {
  campusContributionSubjects,
  campusMediaPublished,
  campusMediaRemoved,
  campusPlaceDraft,
} from '@ltt/contracts';
import type { campusPlaceSearch, campusPlaceScorePolicy } from '@ltt/contracts';
import { enqueue, sql, textSearch } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';

type Draft = z.output<typeof campusPlaceDraft>;
type Search = z.output<typeof campusPlaceSearch>;
type Status = 'pending' | 'approved' | 'rejected';
type RatingPolicy = z.output<typeof campusPlaceScorePolicy>;
const rating = (
  policy: RatingPolicy,
) => sql`CASE WHEN review_count >= ${policy.minReviewCount}
  THEN round(rating_sum::numeric / NULLIF(review_count, 0), ${policy.decimals})::float8 END`;
const fields = (
  policy: RatingPolicy,
) => sql`id, category_id AS "categoryId", name,
  jsonb_build_object('lng', ST_X(location::geometry), 'lat', ST_Y(location::geometry)) AS location,
  price_min AS "priceMin", price_max AS "priceMax", hours, media_ids AS "mediaIds",
  review_count AS "reviewCount", ${rating(policy)} AS rating`;
const point = (p: Draft['location']) =>
  sql`ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography`;
const result = sql`id, place_id AS "placeId", status`;

export function places(db: ServiceDatabase) {
  async function guestPreview(
    school: string,
    id: string,
    policy: RatingPolicy,
  ) {
    const [row] = await db.execute(sql`
      SELECT id, name, hours, price_min AS "priceMin", price_max AS "priceMax",
        review_count AS "reviewCount", ${rating(policy)} AS rating
      FROM places WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL
    `);
    return row;
  }
  function searchNames(school: string, query: string, limit: number) {
    const { matches, rank } = textSearch(sql`name`, query);
    return db.execute(sql`
      SELECT id, name, category_id AS "categoryId" FROM places
      WHERE school_id = ${school} AND removed_at IS NULL AND ${matches}
      ORDER BY ${rank}, id LIMIT ${limit}
    `);
  }
  function search(
    school: string,
    q: Search,
    limit: number,
    policy: RatingPolicy,
  ) {
    const filter = [sql`school_id = ${school} AND removed_at IS NULL`];
    if (q.bounds) {
      const { west, south, east, north } = q.bounds;
      filter.push(
        sql`ST_Intersects(location::geometry, ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326))`,
      );
    }
    if (q.near)
      filter.push(
        sql`ST_DWithin(location, ${point(q.near)}, ${q.near.meters})`,
      );
    if (q.categoryId) filter.push(sql`category_id = ${q.categoryId}`);
    if (q.minPrice !== undefined) filter.push(sql`price_max >= ${q.minPrice}`);
    if (q.maxPrice !== undefined) filter.push(sql`price_min <= ${q.maxPrice}`);
    if (q.minRating !== undefined)
      filter.push(sql`(${rating(policy)}) >= ${q.minRating}`);
    if (q.after) filter.push(sql`id > ${q.after}`);
    return db.execute(sql`SELECT ${fields(policy)} FROM places WHERE ${sql.join(filter, sql` AND `)}
      ORDER BY id LIMIT ${limit}`);
  }
  async function detail(
    school: string,
    id: string,
    after: string | undefined,
    limit: number,
    policy: RatingPolicy,
  ) {
    const [row] = await db.execute(
      sql`SELECT ${fields(policy)} FROM places WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL`,
    );
    requireCampus(row, 'p1.not_found');
    const reviews =
      await db.execute(sql`SELECT user_id AS "authorId", rating, body FROM place_reviews
      WHERE place_id = ${id} AND (${after ?? null}::uuid IS NULL OR user_id > ${after ?? null}::uuid)
      ORDER BY user_id LIMIT ${limit}`);
    return { ...row, reviews };
  }
  async function review(
    tx: DbSession,
    school: string,
    id: string,
    user: string,
    draft: { rating: number; body: string },
  ) {
    const [place] = await tx.execute(
      sql`SELECT id FROM places WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL FOR UPDATE`,
    );
    requireCampus(place, 'p1.not_found');
    const [previous] = await tx.execute<{ rating: number }>(sql`
      SELECT rating FROM place_reviews WHERE place_id = ${id} AND user_id = ${user}`);
    await tx.execute(sql`INSERT INTO place_reviews VALUES (${id}, ${user}, ${draft.rating}, ${draft.body})
      ON CONFLICT (place_id,user_id) DO UPDATE SET rating = excluded.rating, body = excluded.body`);
    await tx.execute(sql`UPDATE places SET rating_sum = rating_sum + ${draft.rating - (previous?.rating ?? 0)},
      review_count = review_count + ${previous ? 0 : 1} WHERE id = ${id}`);
  }
  async function checkDraft(
    tx: DbSession,
    school: string,
    draft: Draft,
    id?: string | null,
  ) {
    const [category] =
      await tx.execute(sql`SELECT id FROM map_categories WHERE school_id = ${school}
      AND id = ${draft.categoryId} FOR KEY SHARE`);
    requireCampus(category, 'p1.not_found');
    if (id) {
      const [place] = await tx.execute(
        sql`SELECT id FROM places WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL`,
      );
      requireCampus(place, 'p1.not_found');
    }
  }
  async function suggest(
    tx: DbSession,
    school: string,
    user: string,
    draft: Draft,
    reserve: (owner: string, target: string, assets: string[]) => Promise<void>,
    placeId?: string,
  ) {
    await checkDraft(tx, school, draft, placeId);
    const [row] = await tx.execute<{
      id: string;
    }>(sql`INSERT INTO place_contributions (school_id, user_id, place_id, draft)
      VALUES (${school}, ${user}, ${placeId ?? null}, ${JSON.stringify(draft)}::jsonb) RETURNING ${result}`);
    requireCampus(row, 'p1.unavailable');
    await reserve(user, row.id, draft.mediaIds);
    return row;
  }
  function contributions(
    school: string,
    after: string | undefined,
    limit: number,
  ) {
    return db.execute(sql`SELECT ${result}, draft FROM place_contributions WHERE school_id = ${school}
      AND status = 'pending' AND (${after ?? null}::uuid IS NULL OR id > ${after ?? null}::uuid)
      ORDER BY id LIMIT ${limit}`);
  }
  async function decide(
    tx: DbSession,
    school: string,
    id: string,
    outcome: Exclude<Status, 'pending'>,
    notify = true,
  ) {
    const [row] = await tx.execute<{
      id: string;
      placeId: string | null;
      status: Status;
      userId: string | null;
      draft: unknown;
    }>(sql`
      SELECT ${result}, user_id AS "userId", draft FROM place_contributions
      WHERE school_id = ${school} AND id = ${id} FOR UPDATE
    `);
    requireCampus(row, 'p1.not_found');
    if (row.status !== 'pending') {
      requireCampus(row.status === outcome, 'p1.conflict');
      return { id, placeId: row.placeId, status: row.status };
    }
    let placeId = row.placeId;
    const draft = campusPlaceDraft.parse(row.draft);
    const mediaEvent = async (subject: string, targetId: string) =>
      enqueue(tx, {
        subject,
        envelope: {
          event_id: randomUUID(),
          entity_id: targetId,
          version: 1,
          payload: { targetId },
        },
        trace: {},
      });
    if (outcome === 'approved') {
      const [previous] = placeId
        ? await tx.execute<{ target: string | null }>(sql`
          SELECT media_target AS target FROM places WHERE id = ${placeId} AND removed_at IS NULL FOR UPDATE`)
        : [];
      if (previous?.target)
        await mediaEvent(campusMediaRemoved, previous.target);
      const mediaTarget = draft.mediaIds.length ? id : null;
      if (mediaTarget) await mediaEvent(campusMediaPublished, mediaTarget);
      await checkDraft(tx, school, draft, placeId);
      const media = sql`ARRAY[${sql.join(
        draft.mediaIds.map((v) => sql`${v}`),
        sql`, `,
      )}]::uuid[]`;
      const [place] = await tx.execute<{ id: string }>(
        placeId
          ? sql`UPDATE places SET category_id = ${draft.categoryId}, name = ${draft.name},
            location = ${point(draft.location)}, price_min = ${draft.priceMin}, price_max = ${draft.priceMax},
              hours = ${draft.hours}, media_ids = ${media}, media_target = ${mediaTarget} WHERE school_id = ${school} AND id = ${placeId} AND removed_at IS NULL RETURNING id`
          : sql`INSERT INTO places (school_id, category_id, name, location, price_min, price_max, hours, media_ids, media_target)
            VALUES (${school}, ${draft.categoryId}, ${draft.name}, ${point(draft.location)}, ${draft.priceMin},
              ${draft.priceMax}, ${draft.hours}, ${media}, ${mediaTarget}) RETURNING id`,
      );
      requireCampus(place, 'p1.not_found');
      placeId = place.id;
    } else if (draft.mediaIds.length) {
      await mediaEvent(campusMediaRemoved, id);
    }
    await tx.execute(
      sql`UPDATE place_contributions SET place_id = ${placeId}, status = ${outcome} WHERE id = ${id}`,
    );
    if (row.userId && notify)
      await enqueue(tx, {
        subject: campusContributionSubjects[outcome],
        envelope: {
          event_id: randomUUID(),
          entity_id: id,
          version: 1,
          payload: { contributionId: id, recipientId: row.userId, placeId },
        },
        trace: {},
      });
    return { id, placeId, status: outcome };
  }
  async function photos(
    school: string,
    id: string,
    load: (target: string) => Promise<unknown>,
  ) {
    const [row] = await db.execute<{
      target: string | null;
    }>(sql`SELECT media_target AS target
      FROM places WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL`);
    requireCampus(row, 'p1.not_found');
    return row.target ? load(row.target) : [];
  }
  async function remove(tx: DbSession, school: string, id: string) {
    const [row] = await tx.execute<{
      target: string | null;
    }>(sql`UPDATE places SET removed_at = statement_timestamp()
      WHERE school_id = ${school} AND id = ${id} AND removed_at IS NULL RETURNING media_target AS target`);
    requireCampus(row, 'p1.not_found');
    if (row.target)
      await enqueue(tx, {
        subject: campusMediaRemoved,
        trace: {},
        envelope: {
          event_id: randomUUID(),
          entity_id: row.target,
          version: 1,
          payload: { targetId: row.target },
        },
      });
  }
  return {
    remove,
    guestPreview,
    search,
    searchNames,
    detail,
    review,
    suggest,
    contributions,
    decide,
    photos,
  };
}
