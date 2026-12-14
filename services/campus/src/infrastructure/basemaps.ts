import { sql } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { campusBasemapBuildInput } from '@ltt/contracts';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';
import type { Bounds } from './pmtiles.js';

type Row = {
  id: string;
  schoolId: string;
  bounds: Bounds;
  maxZoom: number;
  status: 'queued' | 'running' | 'ready' | 'failed';
  failure: string | null;
  tileCount: number | null;
  bytes: string | number | null;
  source: string | null;
  createdAt: string | Date;
  finishedAt: string | Date | null;
  active: boolean;
  tilesUrl: string | null;
  assetsUrl: string | null;
};

const columns = sql`b.id, b.school_id AS "schoolId", b.bounds, b.max_zoom AS "maxZoom",
  b.status, b.failure, b.tile_count AS "tileCount", b.bytes, b.source,
  b.created_at AS "createdAt", b.finished_at AS "finishedAt",
  s.build_id IS NOT NULL AS active, b.tiles_url AS "tilesUrl", b.assets_url AS "assetsUrl"`;
const from = sql`basemap_builds b LEFT JOIN school_basemaps s
  ON s.school_id = b.school_id AND s.build_id = b.id`;

const iso = (value: string | Date) => new Date(value).toISOString();

/** Dạng trả cho trang quản trị (khớp `campusBasemapBuild`). */
export function publicBuild(row: Row) {
  return {
    id: row.id,
    bounds: row.bounds,
    maxZoom: row.maxZoom,
    status: row.status,
    failure: row.failure,
    tileCount: row.tileCount,
    bytes: row.bytes === null ? null : Number(row.bytes),
    source: row.source,
    createdAt: iso(row.createdAt),
    finishedAt: row.finishedAt === null ? null : iso(row.finishedAt),
    active: row.active,
    tilesUrl: row.tilesUrl,
    assetsUrl: row.assetsUrl,
  };
}

export type BasemapJob = {
  id: string;
  schoolId: string;
  bounds: Bounds;
  maxZoom: number;
  lease: string;
};

export function basemaps(db: ServiceDatabase) {
  async function list(school: string, limit: number) {
    const rows = await db.execute<Row>(sql`SELECT ${columns} FROM ${from}
      WHERE b.school_id = ${school} ORDER BY b.created_at DESC, b.id DESC LIMIT ${limit}`);
    return rows.map(publicBuild);
  }
  async function get(school: string, id: string) {
    const [row] = await db.execute<Row>(sql`SELECT ${columns} FROM ${from}
      WHERE b.school_id = ${school} AND b.id = ${id}`);
    return row;
  }
  /** Mỗi trường chỉ có một bản dựng đang chờ hoặc đang chạy. */
  async function create(
    school: string,
    input: z.output<typeof campusBasemapBuildInput>,
  ) {
    const id = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${'basemap:' + school}, 0))`,
      );
      const [busy] = await tx.execute(sql`SELECT 1 FROM basemap_builds
        WHERE school_id = ${school} AND status IN ('queued', 'running') LIMIT 1`);
      requireCampus(!busy, 'p1.conflict');
      const [row] = await tx.execute<{ id: string }>(
        sql`INSERT INTO basemap_builds (school_id, bounds, max_zoom)
          VALUES (${school}, ${JSON.stringify(input.bounds)}::jsonb, ${input.maxZoom}) RETURNING id`,
      );
      return row!.id;
    });
    const row = await get(school, id);
    requireCampus(row, 'p1.not_found');
    return publicBuild(row);
  }
  async function activate(school: string, buildId: string | null) {
    if (buildId === null) {
      await db.execute(
        sql`DELETE FROM school_basemaps WHERE school_id = ${school}`,
      );
      return;
    }
    await db.transaction(async (tx) => {
      const [row] = await tx.execute(sql`SELECT 1 FROM basemap_builds
        WHERE school_id = ${school} AND id = ${buildId} AND status = 'ready' FOR SHARE`);
      requireCampus(row, 'p1.not_found');
      await tx.execute(sql`INSERT INTO school_basemaps (school_id, build_id)
        VALUES (${school}, ${buildId})
        ON CONFLICT (school_id) DO UPDATE SET build_id = excluded.build_id`);
    });
  }
  /** URL của bản đang bật, để GET /map ưu tiên hơn giá trị trong cài đặt. */
  async function active(school: string) {
    const [row] = await db.execute<{ tilesUrl: string; assetsUrl: string }>(
      sql`SELECT b.tiles_url AS "tilesUrl", b.assets_url AS "assetsUrl"
        FROM school_basemaps s JOIN basemap_builds b ON b.id = s.build_id
        WHERE s.school_id = ${school}`,
    );
    return row;
  }
  /**
   * Xoá một bản dựng: không xoá bản đang bật hoặc đang chạy. `purge` xoá file
   * trên bucket trước; lỗi ở đó giữ nguyên dòng để admin thử lại.
   */
  async function remove(
    school: string,
    id: string,
    purge: (school: string, id: string) => Promise<void>,
  ) {
    const row = await get(school, id);
    requireCampus(row, 'p1.not_found');
    requireCampus(!row.active && row.status !== 'running', 'p1.conflict');
    if (row.status !== 'queued') await purge(school, id);
    const [gone] = await db.execute(sql`DELETE FROM basemap_builds b
      WHERE b.school_id = ${school} AND b.id = ${id} AND b.status <> 'running'
        AND NOT EXISTS (SELECT 1 FROM school_basemaps s WHERE s.build_id = b.id)
      RETURNING b.id`);
    requireCampus(gone, 'p1.conflict');
  }
  /** Đánh dấu bản chạy quá lâu là lỗi rồi nhận bản đang chờ cũ nhất. */
  async function claim(staleMinutes: number) {
    await db.execute(sql`UPDATE basemap_builds
      SET status = 'failed', failure = 'timeout', finished_at = now()
      WHERE status = 'running'
        AND started_at < now() - make_interval(mins => ${staleMinutes}::int)`);
    const [row] = await db.execute<BasemapJob>(sql`UPDATE basemap_builds
      SET status = 'running', started_at = now(), lease = gen_random_uuid()
      WHERE id = (SELECT id FROM basemap_builds WHERE status = 'queued'
        ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING id, school_id AS "schoolId", bounds, max_zoom AS "maxZoom", lease`);
    return row;
  }
  /** Chỉ ghi kết quả khi bản dựng vẫn là lượt chạy này (chưa bị coi là treo). */
  async function finish(
    job: BasemapJob,
    result:
      | {
          tileCount: number;
          bytes: number;
          source: string;
          tilesUrl: string;
          assetsUrl: string;
        }
      | { failure: string },
  ) {
    const owned = sql`id = ${job.id} AND status = 'running' AND lease = ${job.lease}`;
    const [row] = await db.execute(
      'failure' in result
        ? sql`UPDATE basemap_builds SET status = 'failed', failure = ${result.failure},
            finished_at = now() WHERE ${owned} RETURNING id`
        : sql`UPDATE basemap_builds SET status = 'ready', failure = NULL,
            tile_count = ${result.tileCount}, bytes = ${result.bytes}, source = ${result.source},
            tiles_url = ${result.tilesUrl}, assets_url = ${result.assetsUrl}, finished_at = now()
            WHERE ${owned} RETURNING id`,
    );
    return Boolean(row);
  }
  /** Bản dựng cũ vượt quá số cần giữ (không tính bản đang bật). */
  async function surplus(school: string, keep: number) {
    const rows = await db.execute<{ id: string }>(sql`SELECT b.id FROM ${from}
      WHERE b.school_id = ${school} AND b.status IN ('ready', 'failed') AND s.build_id IS NULL
      ORDER BY b.created_at DESC, b.id DESC OFFSET ${keep}`);
    return rows.map((row) => row.id);
  }
  return { list, create, activate, active, remove, claim, finish, surplus };
}
export type Basemaps = ReturnType<typeof basemaps>;
