import { z } from 'zod';
import { campusBasemap, campusPlaceDraft } from './campus-wire.js';

const id = z.uuid();
const school = z.strictObject({ schoolId: id });
const item = school.extend({ id });
const empty = z.strictObject({});
const ok = z.strictObject({ ok: z.literal(true) });
export const basemapUploadInput = school.extend({
  ownerId: id,
  bytes: z.int().positive(),
});
export const basemapCompleteInput = school.extend({ ownerId: id, id });
export const basemapUpload = z.strictObject({
  id,
  url: z.url(),
  expiresAt: z.iso.datetime(),
  headers: z.record(z.string(), z.string()),
});
export const basemapComplete = z.strictObject({
  tilesUrl: z.url({ protocol: /^https$/u }),
});
const basemapVersion = z.strictObject({
  id,
  basemap: campusBasemap,
  active: z.boolean(),
  createdAt: z.iso.datetime(),
});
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
  ticket: route(
    'POST',
    '/basemaps/uploads',
    school,
    empty,
    z.strictObject({ bytes: z.int().positive() }),
    basemapUpload,
  ),
  complete: route(
    'POST',
    '/basemaps/uploads/:id/complete',
    item,
    empty,
    z
      .strictObject({
        assetsUrl: campusBasemap.shape.assetsUrl.refine(Boolean),
        maxZoom: campusBasemap.shape.maxZoom,
        focusZoom: campusBasemap.shape.focusZoom,
      })
      .refine((value) => value.focusZoom <= value.maxZoom),
    basemapVersion,
  ),
  history: route(
    'GET',
    '/basemaps',
    school,
    page,
    empty,
    z.strictObject({ items: z.array(basemapVersion) }),
  ),
  activate: route(
    'PUT',
    '/basemaps/:id/active',
    item,
    empty,
    empty,
    basemapVersion,
  ),
  reset: route('PUT', '/basemaps/default', school, empty, empty, ok),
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
          createdAt: z.iso.datetime(),
        }),
      ),
    }),
  ),
} as const;
