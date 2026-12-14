import { z } from 'zod';
import { campusPlaceDraft } from './campus-wire.js';

const id = z.uuid();
const school = z.strictObject({ schoolId: id });
const item = school.extend({ id });
const empty = z.strictObject({});
const ok = z.strictObject({ ok: z.literal(true) });
function route<
  P extends z.ZodType,
  Q extends z.ZodType,
  B extends z.ZodType,
  R extends z.ZodType,
>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  params: P,
  query: Q,
  body: B,
  result: R,
) {
  return {
    method,
    path: `/internal/v1/campus/:schoolId/map${path}` as const,
    publicPath: `/api/v1/campus/:schoolId/map${path}` as const,
    target: 'campus',
    callers: ['gateway'],
    permission: 'MANAGE_CAMPUS_DATA',
    params,
    query,
    body,
    result,
  } as const;
}
const page = z.strictObject({ before: id.optional() });
export const basemapRoutes = {
  createPlace: route(
    'POST',
    '/places',
    school,
    empty,
    campusPlaceDraft,
    z.strictObject({ id }),
  ),
  editPlace: route(
    'PUT',
    '/places/:id',
    item,
    empty,
    campusPlaceDraft,
    z.strictObject({ id }),
  ),
  removePlace: route('DELETE', '/places/:id', item, empty, empty, ok),
  audit: route(
    'GET',
    '/audit',
    school,
    page,
    empty,
    z.strictObject({
      items: z.array(
        z.strictObject({
          id,
          actorId: id.nullable(),
          targetId: id,
          action: z.string(),
          previousBuildId: id.nullable().optional(),
          buildId: id.nullable().optional(),
          createdAt: z.iso.datetime(),
        }),
      ),
    }),
  ),
} as const;
