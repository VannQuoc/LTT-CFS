import { campusBasemap } from '@ltt/contracts';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';

type Basemap = z.infer<typeof campusBasemap>;
const time = sql`to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;
const fields = sql`id,basemap,active,${time}`;

export function auditMap(
  tx: DbSession,
  school: string,
  actor: string,
  target: string,
  action: string,
) {
  return tx.execute(sql`INSERT INTO campus_map_audit (school_id,actor_id,target_id,action)
    VALUES (${school},${actor},${target},${action})`);
}
export function basemaps(db: ServiceDatabase) {
  return {
    async current(school: string) {
      const [row] = await db.execute<{ basemap: unknown }>(
        sql`SELECT basemap FROM campus_basemap_versions WHERE school_id = ${school} AND active`,
      );
      return row ? campusBasemap.parse(row.basemap) : undefined;
    },
    async record(
      tx: DbSession,
      school: string,
      actor: string,
      id: string,
      basemap: Basemap,
    ) {
      const [created] =
        await tx.execute(sql`INSERT INTO campus_basemap_versions (id,school_id,basemap)
        VALUES (${id},${school},${JSON.stringify(basemap)}::jsonb) ON CONFLICT (id) DO NOTHING RETURNING ${fields}`);
      if (created) {
        await auditMap(tx, school, actor, id, 'basemap.upload');
        return created;
      }
      const [existing] = await tx.execute(
        sql`SELECT ${fields} FROM campus_basemap_versions WHERE id = ${id} AND school_id = ${school}`,
      );
      requireCampus(existing, 'p1.not_found');
      return existing;
    },
    history(school: string, before: string | undefined, limit: number) {
      return db.execute(sql`SELECT ${fields} FROM campus_basemap_versions WHERE school_id = ${school}
        AND (${before ?? null}::uuid IS NULL OR (created_at,id) < (SELECT created_at,id FROM campus_basemap_versions
          WHERE school_id = ${school} AND id = ${before ?? null})) ORDER BY created_at DESC,id DESC LIMIT ${limit}`);
    },
    async activate(tx: DbSession, school: string, actor: string, id?: string) {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${school + ':basemap'}, 0))`,
      );
      if (id) {
        const [selected] = await tx.execute<{ active: boolean }>(
          sql`SELECT ${fields} FROM campus_basemap_versions WHERE school_id = ${school} AND id = ${id}`,
        );
        requireCampus(selected, 'p1.not_found');
        if (selected.active) return selected;
      }
      await tx.execute(
        sql`UPDATE campus_basemap_versions SET active = false WHERE school_id = ${school} AND active`,
      );
      if (!id) {
        await auditMap(tx, school, actor, school, 'basemap.reset');
        return { ok: true };
      }
      const [active] =
        await tx.execute(sql`UPDATE campus_basemap_versions SET active = true
        WHERE school_id = ${school} AND id = ${id} RETURNING ${fields}`);
      await auditMap(tx, school, actor, id, 'basemap.activate');
      return active;
    },
    audit(school: string, before: string | undefined, limit: number) {
      return db.execute(sql`SELECT id,actor_id AS "actorId",target_id AS "targetId",action,${time}
        FROM campus_map_audit WHERE school_id = ${school} AND (${before ?? null}::uuid IS NULL OR id < ${before ?? null})
        ORDER BY id DESC LIMIT ${limit}`);
    },
  };
}
