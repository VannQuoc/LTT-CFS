import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { campusRoutes } from '@ltt/contracts';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';

type Category = z.output<typeof campusRoutes.createCategory.body>;
type Label = z.output<typeof campusRoutes.createLabel.body>;
const categories = sql`id, name, icon_key AS "iconKey", colour_token AS "colourToken"`;
export function schoolMap(db: ServiceDatabase) {
  async function get(school: string, limit: number) {
    return db.transaction(async (tx) => {
      const [map] = await tx.execute(
        sql`SELECT viewport FROM school_maps WHERE school_id = ${school}`,
      );
      const cats = await tx.execute(sql`SELECT ${categories} FROM map_categories
        WHERE school_id = ${school} ORDER BY name, id LIMIT ${limit}`);
      const labels =
        await tx.execute(sql`SELECT id, label, shape FROM map_labels
        WHERE school_id = ${school} ORDER BY id LIMIT ${limit}`);
      return { viewport: map?.viewport ?? null, categories: cats, labels };
    });
  }
  async function viewport(
    school: string,
    value: z.output<typeof campusRoutes.viewport.body>,
    tx: DbSession = db,
  ) {
    await tx.execute(sql`INSERT INTO school_maps (school_id, viewport)
      VALUES (${school}, ${JSON.stringify(value)}::jsonb)
      ON CONFLICT (school_id) DO UPDATE SET viewport = excluded.viewport`);
  }
  async function category(
    school: string,
    value: Category,
    id?: string,
    tx: DbSession = db,
  ) {
    const [row] = await tx.execute<{ id: string }>(
      id
        ? sql`UPDATE map_categories SET name = ${value.name}, icon_key = ${value.iconKey}, colour_token = ${value.colourToken}
          WHERE school_id = ${school} AND id = ${id} RETURNING ${categories}`
        : sql`INSERT INTO map_categories (school_id,name,icon_key,colour_token)
          VALUES (${school},${value.name},${value.iconKey},${value.colourToken}) RETURNING ${categories}`,
    );
    requireCampus(row, 'p1.not_found');
    return row;
  }
  async function label(
    school: string,
    value: Label,
    id?: string,
    tx: DbSession = db,
  ) {
    const shape = JSON.stringify(value.shape);
    const [row] = await tx.execute<{ id: string }>(
      id
        ? sql`UPDATE map_labels SET label = ${value.label}, shape = ${shape}::jsonb
          WHERE school_id = ${school} AND id = ${id} RETURNING id,label,shape`
        : sql`INSERT INTO map_labels (school_id,label,shape)
          VALUES (${school},${value.label},${shape}::jsonb) RETURNING id,label,shape`,
    );
    requireCampus(row, 'p1.not_found');
    return row;
  }
  async function remove(
    school: string,
    id: string,
    kind: 'category' | 'label',
    session?: DbSession,
  ) {
    const work = async (tx: DbSession) => {
      const table = kind === 'category' ? sql`map_categories` : sql`map_labels`;
      const [row] = await tx.execute(
        sql`SELECT id FROM ${table} WHERE school_id = ${school} AND id = ${id} FOR UPDATE`,
      );
      requireCampus(row, 'p1.not_found');
      if (kind === 'category') {
        const [used] =
          await tx.execute(sql`SELECT 1 FROM places WHERE category_id = ${id}
          UNION ALL SELECT 1 FROM place_contributions WHERE school_id = ${school} AND status = 'pending'
            AND draft->>'categoryId' = ${id} LIMIT 1`);
        requireCampus(!used, 'p1.conflict');
      }
      await tx.execute(sql`DELETE FROM ${table} WHERE id = ${id}`);
    };
    if (session) await work(session);
    else await db.transaction(work);
  }
  return { get, viewport, category, label, remove };
}
