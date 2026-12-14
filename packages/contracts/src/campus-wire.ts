import { z } from 'zod';
import { placeSearchResults, searchQuery } from './search-wire.js';
import { mediaEvidenceResult } from './media-wire.js';
import type { PermissionName } from './permissions.js';

const empty = z.strictObject({});
const uuid = z.uuid();
const text = z.string().trim().min(1);
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
export const campusPoint = z.strictObject({ lng: longitude, lat: latitude });
export const campusBounds = z
  .strictObject({
    west: longitude,
    south: latitude,
    east: longitude,
    north: latitude,
  })
  .refine((b) => b.west < b.east && b.south < b.north);
const price = z.int().nonnegative();
const scores = z.record(z.string().regex(/^[a-z][a-zA-Z0-9]*$/u), z.number());
export const campusTeacherDraft = z.strictObject({ name: text, subject: text });
export const campusTeacherImport = z.array(
  campusTeacherDraft.extend({ externalKey: text }),
);
const teacher = campusTeacherDraft.extend({
  id: uuid,
  reviewCount: z.int().nonnegative(),
  averages: scores,
  rating: z.number().nullable(),
});
const reviewsInput = z.strictObject({
  anonymous: z.boolean().default(true),
  scores,
  body: text,
});
const reviewFields = reviewsInput
  .extend({
    id: z.uuidv4(),
    version: z.int().positive(),
    publishedAt: z.iso.datetime(),
    mine: z.boolean().optional(),
    reviewerDisplayName: text.optional(),
    authorId: uuid.optional(),
  })
  .refine(
    (row) =>
      !row.anonymous ||
      (row.authorId === undefined && row.reviewerDisplayName === undefined),
  );
// Giữ kiểu cũ tùy chọn trong hợp đồng khi cập nhật Gateway trước Campus.
const review = reviewFields.transform(
  ({ authorId: _legacyAuthorId, ...row }): z.output<typeof reviewFields> => row,
);
const teacherDetail = teacher.extend({
  criteria: z.array(z.string()),
  scoreMin: z.number(),
  scoreMax: z.number(),
  reviews: z.array(review),
  myReview: review.nullable(),
});
const category = z.strictObject({
  name: text,
  iconKey: text,
  colourToken: text,
});
const label = z.strictObject({
  label: text,
  shape: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('point'), point: campusPoint }),
    z.strictObject({
      type: z.literal('polygon'),
      points: z.array(campusPoint).min(3),
    }),
  ]),
});
// Nền bản đồ tự host (Plan 2 §5): URL rỗng nghĩa là chưa có nền, web chỉ hiện danh sách.
const basemapUrl = z.union([
  z.literal(''),
  z.url({ protocol: /^https$/u }).refine((value) => !value.endsWith('/')),
]);
export const campusBasemap = z
  .strictObject({
    tilesUrl: basemapUrl,
    assetsUrl: basemapUrl,
    maxZoom: z.number().min(0).max(22),
    focusZoom: z.number().min(0).max(22),
  })
  .refine((b) => b.focusZoom <= b.maxZoom)
  .refine((b) => (b.tilesUrl === '') === (b.assetsUrl === ''));
// Nguồn để Campus tự tạo nền bản đồ (cấu hình nền tảng `campus.map.build`).
const sourceUrl = z.url({ protocol: /^https$/u });
export const campusBasemapBuildConfig = z
  .strictObject({
    sourceUrl: sourceUrl.refine((value) => value.includes('{date}')),
    lookbackDays: z.int().min(0).max(30),
    assetsUrl: sourceUrl.refine((value) => !value.endsWith('/')),
    fontStacks: z
      .array(z.string().regex(/^[A-Za-z0-9 ]+$/u))
      .min(1)
      .max(8),
    glyphRanges: z
      .array(z.string().regex(/^\d+-\d+$/u))
      .min(1)
      .max(32),
    flavors: z
      .array(z.enum(['light', 'dark', 'white', 'grayscale', 'black']))
      .min(1),
    maxZoom: z.int().min(10).max(15),
    maxTiles: z.int().min(1).max(100_000),
    concurrency: z.int().min(1).max(32),
    timeoutSeconds: z.int().min(5).max(300),
    pollSeconds: z.int().min(1).max(600),
    staleMinutes: z.int().min(5).max(1440),
    keepBuilds: z.int().min(1).max(50),
  })
  .refine((c) => new Set(c.fontStacks).size === c.fontStacks.length)
  .refine((c) => new Set(c.glyphRanges).size === c.glyphRanges.length)
  .refine((c) => new Set(c.flavors).size === c.flavors.length);
export const campusBasemapBuildInput = z.strictObject({
  bounds: campusBounds,
  maxZoom: z.int().min(10).max(15),
});
export const campusBasemapBuildStatus = z.enum([
  'queued',
  'running',
  'ready',
  'failed',
]);
export const campusBasemapBuild = z.strictObject({
  id: uuid,
  bounds: campusBounds,
  maxZoom: z.int(),
  status: campusBasemapBuildStatus,
  failure: z.string().nullable(),
  tileCount: z.int().nonnegative().nullable(),
  bytes: z.int().nonnegative().nullable(),
  source: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  finishedAt: z.iso.datetime({ offset: true }).nullable(),
  active: z.boolean(),
  tilesUrl: z.string().nullable(),
  assetsUrl: z.string().nullable(),
});
export const campusPlaceScorePolicy = z.strictObject({
  step: z.int().positive(),
  aggregate: z.literal('arithmetic_mean'),
  rounding: z.literal('half_up'),
  decimals: z.int().min(0).max(3),
  minReviewCount: z.int().positive(),
});
export const campusPlaceScoreScale = campusPlaceScorePolicy.extend({
  min: z.int().nonnegative(),
  max: z.int().positive(),
});
const map = z.strictObject({
  viewport: campusBounds.nullable(),
  categories: z.array(category.extend({ id: uuid })),
  labels: z.array(label.extend({ id: uuid })),
  scoreScale: campusPlaceScoreScale.optional(),
  basemap: campusBasemap.optional(),
});
export const campusPlaceDraft = z
  .strictObject({
    categoryId: uuid,
    name: text,
    location: campusPoint,
    priceMin: price,
    priceMax: price,
    hours: z.string(),
    mediaIds: z.array(uuid),
  })
  .refine(
    (p) =>
      p.priceMin <= p.priceMax &&
      new Set(p.mediaIds).size === p.mediaIds.length,
  );
const place = campusPlaceDraft.safeExtend({
  id: uuid,
  reviewCount: z.int().nonnegative(),
  rating: z.number().nullable(),
});
const placeReview = z.strictObject({ rating: z.int(), body: text });
const placeDetail = place.safeExtend({
  reviews: z.array(placeReview.extend({ authorId: uuid })),
  scoreScale: campusPlaceScoreScale.optional(),
});
export const campusPlaceSearch = z
  .strictObject({
    bounds: campusBounds.optional(),
    near: campusPoint.extend({ meters: z.number().positive() }).optional(),
    categoryId: uuid.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
    minRating: z.number().optional(),
    after: uuid.optional(),
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
  );
const contribution = z.strictObject({
  placeId: uuid.optional(),
  draft: campusPlaceDraft,
});
const contributionStatus = z.enum(['pending', 'approved', 'rejected']);
const contributionResult = z.strictObject({
  id: uuid,
  placeId: uuid.nullable(),
  status: contributionStatus,
});
const savedList = z.strictObject({ id: uuid, name: text });
const savedDraft = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('teacher'),
    targetId: uuid,
    note: text.optional(),
  }),
  z.strictObject({
    type: z.literal('place'),
    targetId: uuid,
    note: text.optional(),
  }),
  z.strictObject({
    type: z.literal('pin'),
    label: text,
    coordinates: campusPoint,
    note: text.optional(),
  }),
]);
const savedItem = z.strictObject({
  id: uuid,
  type: z.enum(['teacher', 'place', 'pin']),
  targetId: uuid.nullable(),
  label: text.nullable(),
  coordinates: campusPoint.nullable(),
  note: text.nullable(),
});
const school = z.strictObject({ schoolId: uuid });
const target = school.extend({ id: uuid });
const item = school.extend({ id: uuid, itemId: uuid });
const pageQuery = z.strictObject({ after: uuid.optional() });
const ok = z.strictObject({ ok: z.literal(true) });
function route<
  M extends 'GET' | 'POST' | 'PUT' | 'DELETE',
  S extends `/${string}`,
  P extends z.ZodType,
  Q extends z.ZodType,
  B extends z.ZodType,
  R extends z.ZodType,
  F extends PermissionName,
>(
  method: M,
  suffix: S,
  permission: F,
  params: P,
  query: Q,
  body: B,
  result: R,
) {
  return {
    method,
    path: `/internal/v1/campus/:schoolId${suffix}`,
    publicPath: `/api/v1/campus/:schoolId${suffix}`,
    target: 'campus',
    permission,
    callers: ['gateway'],
    params,
    query,
    body,
    result,
  } as const;
}
const admin = 'MANAGE_CAMPUS_DATA';
const moderator = 'MODERATE_PLACES';
const view = 'VIEW_SPACE';
export const campusRoutes = {
  searchPlaceNames: route(
    'GET',
    '/search/places',
    view,
    school,
    searchQuery,
    empty,
    placeSearchResults,
  ),
  teachers: route(
    'GET',
    '/teachers',
    view,
    school,
    pageQuery.extend({
      name: text.optional(),
      subject: text.optional(),
    }),
    empty,
    z.array(teacher),
  ),
  teacher: route(
    'GET',
    '/teachers/:id',
    view,
    target,
    pageQuery,
    empty,
    teacherDetail,
  ),
  createTeacher: route(
    'POST',
    '/teachers',
    admin,
    school,
    empty,
    campusTeacherDraft,
    teacher,
  ),
  updateTeacher: route(
    'PUT',
    '/teachers/:id',
    admin,
    target,
    empty,
    campusTeacherDraft,
    teacher,
  ),
  reviewTeacher: route(
    'PUT',
    '/teachers/:id/my-review',
    'COMMENT',
    target,
    empty,
    reviewsInput,
    review,
  ),
  map: route('GET', '/map', view, school, empty, empty, map),
  viewport: route(
    'PUT',
    '/map/viewport',
    admin,
    school,
    empty,
    campusBounds,
    ok,
  ),
  basemapBuilds: route(
    'GET',
    '/map/basemaps',
    admin,
    school,
    empty,
    empty,
    z.array(campusBasemapBuild),
  ),
  createBasemapBuild: route(
    'POST',
    '/map/basemaps',
    admin,
    school,
    empty,
    campusBasemapBuildInput,
    campusBasemapBuild,
  ),
  activateBasemap: route(
    'PUT',
    '/map/basemap',
    admin,
    school,
    empty,
    z.strictObject({ buildId: uuid.nullable() }),
    ok,
  ),
  deleteBasemapBuild: route(
    'DELETE',
    '/map/basemaps/:id',
    admin,
    target,
    empty,
    empty,
    ok,
  ),
  createCategory: route(
    'POST',
    '/map/categories',
    admin,
    school,
    empty,
    category,
    category.extend({ id: uuid }),
  ),
  updateCategory: route(
    'PUT',
    '/map/categories/:id',
    admin,
    target,
    empty,
    category,
    category.extend({ id: uuid }),
  ),
  deleteCategory: route(
    'DELETE',
    '/map/categories/:id',
    admin,
    target,
    empty,
    empty,
    ok,
  ),
  createLabel: route(
    'POST',
    '/map/labels',
    admin,
    school,
    empty,
    label,
    label.extend({ id: uuid }),
  ),
  updateLabel: route(
    'PUT',
    '/map/labels/:id',
    admin,
    target,
    empty,
    label,
    label.extend({ id: uuid }),
  ),
  deleteLabel: route(
    'DELETE',
    '/map/labels/:id',
    admin,
    target,
    empty,
    empty,
    ok,
  ),
  searchPlaces: route(
    'POST',
    '/places/search',
    view,
    school,
    empty,
    campusPlaceSearch,
    z.array(place),
  ),
  place: route(
    'GET',
    '/places/:id',
    view,
    target,
    pageQuery,
    empty,
    placeDetail,
  ),
  photos: route(
    'GET',
    '/places/:id/photos',
    view,
    target,
    empty,
    empty,
    mediaEvidenceResult,
  ),
  reviewPlace: route(
    'PUT',
    '/places/:id/my-review',
    'COMMENT',
    target,
    empty,
    placeReview,
    ok,
  ),
  suggestPlace: route(
    'POST',
    '/contributions',
    'POST',
    school,
    empty,
    contribution,
    contributionResult,
  ),
  contributions: route(
    'GET',
    '/contributions',
    moderator,
    school,
    pageQuery,
    empty,
    z.array(contributionResult.extend({ draft: campusPlaceDraft })),
  ),
  decideContribution: route(
    'PUT',
    '/contributions/:id/decision',
    moderator,
    target,
    empty,
    z.strictObject({ outcome: z.enum(['approved', 'rejected']) }),
    contributionResult,
  ),
  savedLists: route(
    'GET',
    '/saved',
    view,
    school,
    pageQuery,
    empty,
    z.array(savedList),
  ),
  savedList: route(
    'GET',
    '/saved/:id',
    view,
    target,
    pageQuery,
    empty,
    savedList.extend({ items: z.array(savedItem) }),
  ),
  createList: route(
    'POST',
    '/saved',
    view,
    school,
    empty,
    savedList.omit({ id: true }),
    savedList,
  ),
  renameList: route(
    'PUT',
    '/saved/:id',
    view,
    target,
    empty,
    savedList.omit({ id: true }),
    savedList,
  ),
  deleteList: route('DELETE', '/saved/:id', view, target, empty, empty, ok),
  addSavedItem: route(
    'POST',
    '/saved/:id/items',
    view,
    target,
    empty,
    savedDraft,
    savedItem,
  ),
  updateSavedItem: route(
    'PUT',
    '/saved/:id/items/:itemId',
    view,
    item,
    empty,
    savedDraft,
    savedItem,
  ),
  deleteSavedItem: route(
    'DELETE',
    '/saved/:id/items/:itemId',
    view,
    item,
    empty,
    empty,
    ok,
  ),
};
export const campusContributionSubjects = {
  approved: 'campus.place.contribution.approved.v1',
  rejected: 'campus.place.contribution.rejected.v1',
} as const;
export const campusContributionDecided = z.strictObject({
  contributionId: uuid,
  recipientId: uuid,
  placeId: uuid.nullable(),
});
