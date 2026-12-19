import { z } from 'zod';
import { createGatewayRequest, json, segment } from './p1-client';

// Schema phía client cho docs/api/campus.md (hợp đồng gốc: packages/contracts
// campus-wire.ts). Dùng z.object (không strict) để backend thêm trường không làm
// hỏng client, giống p1-client.
const point = z.object({ lng: z.number(), lat: z.number() });
const scores = z.record(z.string(), z.number());
const teacher = z.object({
  id: z.string(),
  name: z.string(),
  subject: z.string(),
  reviewCount: z.int().nonnegative(),
  averages: scores,
  rating: z.number().nullable(),
});
const teacherReview = z
  .object({
    id: z.string(),
    version: z.int().positive(),
    anonymous: z.boolean(),
    scores,
    body: z.string(),
    publishedAt: z.iso.datetime({ offset: true }),
    mine: z.boolean().optional(),
    reviewerDisplayName: z.string().optional(),
  })
  // Đánh giá ẩn danh mất tên ngay khi parse, kể cả khi server gửi nhầm. Mã người
  // viết (`authorId` của bản cũ) không bao giờ được giữ lại.
  .transform(
    ({
      reviewerDisplayName,
      ...review
    }): typeof review & {
      reviewerDisplayName?: string;
    } =>
      review.anonymous || reviewerDisplayName === undefined
        ? review
        : { ...review, reviewerDisplayName },
  );
const teacherDetail = teacher.extend({
  criteria: z.array(z.string()),
  scoreMin: z.number(),
  scoreMax: z.number(),
  reviews: z.array(teacherReview),
  myReview: teacherReview.nullable(),
});
const category = z.object({
  id: z.string(),
  name: z.string(),
  iconKey: z.string(),
  colourToken: z.string(),
});
// Thang điểm quán (T13d); thiếu khi server cũ hơn thì giao diện dùng 1–5.
const scoreScale = z.object({
  min: z.int(),
  max: z.int(),
  step: z.int().positive(),
  decimals: z.int().min(0).max(3),
  minReviewCount: z.int().positive(),
});
// Nền bản đồ tự host (`campus.map.basemap`); thiếu hoặc URL rỗng thì không vẽ bản đồ.
const basemap = z.object({
  tilesUrl: z.string(),
  assetsUrl: z.string(),
  maxZoom: z.number(),
  focusZoom: z.number(),
});
const map = z.object({
  viewport: z
    .object({
      west: z.number(),
      south: z.number(),
      east: z.number(),
      north: z.number(),
    })
    .nullable(),
  categories: z.array(category),
  labels: z.array(z.object({ id: z.string(), label: z.string() })),
  scoreScale: scoreScale.optional(),
  basemap: basemap.optional(),
});
const bounds = z.object({
  west: z.number(),
  south: z.number(),
  east: z.number(),
  north: z.number(),
});
// Bản nền bản đồ trường tự tạo trong trang quản trị (Campus dựng ở nền).
const basemapBuild = z.object({
  id: z.string(),
  bounds,
  maxZoom: z.int(),
  status: z.enum(['queued', 'running', 'ready', 'failed']),
  failure: z.string().nullable(),
  tileCount: z.int().nullable(),
  bytes: z.number().nullable(),
  source: z.string().nullable(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  active: z.boolean(),
  tilesUrl: z.string().nullable(),
  assetsUrl: z.string().nullable(),
});
const place = z.object({
  id: z.string(),
  categoryId: z.string(),
  name: z.string(),
  location: point,
  priceMin: z.int().nonnegative(),
  priceMax: z.int().nonnegative(),
  hours: z.string(),
  mediaIds: z.array(z.string()),
  reviewCount: z.int().nonnegative(),
  rating: z.number().nullable(),
});
const placeDetail = place.extend({
  reviews: z.array(z.object({ rating: z.int(), body: z.string() })),
  scoreScale: scoreScale.optional(),
});
const contribution = z.object({
  id: z.string(),
  placeId: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'rejected']),
});
const pendingContribution = contribution.extend({
  draft: z.object({
    categoryId: z.string(),
    name: z.string(),
    location: point,
    priceMin: z.int().nonnegative(),
    priceMax: z.int().nonnegative(),
    hours: z.string(),
    mediaIds: z.array(z.string()),
  }),
});
const ok = z.object({ ok: z.literal(true) });
const savedList = z.object({ id: z.string(), name: z.string() });
const savedItem = z.object({
  id: z.string(),
  type: z.enum(['teacher', 'place', 'pin']),
  targetId: z.string().nullable(),
  label: z.string().nullable(),
  coordinates: point.nullable(),
  note: z.string().nullable(),
});
const savedListDetail = savedList.extend({ items: z.array(savedItem) });
const photo = z.object({
  id: z.string(),
  state: z.string(),
  blurhash: z.string().nullable(),
  variants: z.array(
    z.object({ width: z.int(), height: z.int(), url: z.string() }),
  ),
});

// Lịch học (packages/contracts timetable-wire.ts). `day` 1 là thứ Hai, 7 là Chủ nhật.
const lesson = z.object({
  day: z.int().min(1).max(7),
  period: z.int().positive(),
  subject: z.string(),
  start: z.string(),
  end: z.string(),
  room: z.string().optional(),
});
const myTimetable = z.object({
  items: z.array(
    z.object({
      classId: z.string(),
      name: z.string(),
      version: z
        .object({
          id: z.string(),
          classId: z.string(),
          effectiveFrom: z.string(),
          lessons: z.array(lesson),
        })
        .nullable(),
      today: z.array(lesson),
      next: z.object({ date: z.string(), lesson }).nullable(),
    }),
  ),
});
// Tin trường (school-news-wire.ts): tin chính thức và tin lấy từ trang của trường.
const newsItem = z.object({
  id: z.string(),
  title: z.string(),
  summary: z.string(),
  url: z.string().nullable(),
  publishedAt: z.string(),
  source: z.string(),
  accountId: z.string().nullable(),
});

export type Lesson = z.output<typeof lesson>;
export type MyTimetable = z.output<typeof myTimetable>;
export type ClassTimetable = MyTimetable['items'][number];
export type NewsItem = z.output<typeof newsItem>;
export type Teacher = z.output<typeof teacher>;
export type TeacherReview = z.output<typeof teacherReview>;
export type TeacherDetail = z.output<typeof teacherDetail>;
export type MapCategory = z.output<typeof category>;
export type SchoolMap = z.output<typeof map>;
export type Basemap = z.output<typeof basemap>;
export type BasemapBuild = z.output<typeof basemapBuild>;
export type Place = z.output<typeof place>;
export type PlaceDetail = z.output<typeof placeDetail>;
export type Contribution = z.output<typeof contribution>;
export type PendingContribution = z.output<typeof pendingContribution>;
export type Viewport = NonNullable<SchoolMap['viewport']>;
export type GeoPoint = z.output<typeof point>;
export type SavedList = z.output<typeof savedList>;
export type SavedItem = z.output<typeof savedItem>;
export type SavedListDetail = z.output<typeof savedListDetail>;
export type PlacePhoto = z.output<typeof photo>;
export type SavedDraft =
  | { type: 'teacher' | 'place'; targetId: string; note?: string }
  | { type: 'pin'; label: string; coordinates: GeoPoint; note?: string };
export type ScoreScale = z.output<typeof scoreScale>;
export type TeacherReviewInput = {
  anonymous: boolean;
  scores: Record<string, number>;
  body: string;
};
export type PlaceSearch = {
  near?: GeoPoint & { meters: number };
  categoryId?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  after?: string;
};
export type PlaceDraft = {
  categoryId: string;
  name: string;
  location: GeoPoint;
  priceMin: number;
  priceMax: number;
  hours: string;
  mediaIds: string[];
};

export function createCampusClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  const base = (schoolId: string) => '/v1/campus/' + segment(schoolId);

  return {
    teachers: (
      schoolId: string,
      filters: { name?: string; subject?: string; after?: string },
      signal?: AbortSignal,
    ) =>
      read(withQuery(base(schoolId) + '/teachers', filters), z.array(teacher), {
        signal,
      }),
    teacher: (
      schoolId: string,
      id: string,
      after?: string,
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(base(schoolId) + '/teachers/' + segment(id), { after }),
        teacherDetail,
        { signal },
      ),
    reviewTeacher: (schoolId: string, id: string, body: TeacherReviewInput) =>
      read(
        base(schoolId) + '/teachers/' + segment(id) + '/my-review',
        teacherReview,
        json(body, 'PUT'),
      ),
    /** Lịch học của các lớp người xem đang ở; 404 khi trường chưa mở lịch học. */
    myTimetable: (schoolId: string, date?: string, signal?: AbortSignal) =>
      read(withQuery(base(schoolId) + '/timetable/me', { date }), myTimetable, {
        signal,
      }),
    /** Tin trường mới nhất trước; `after` là ID tin cuối của trang trước. */
    news: (schoolId: string, after?: string, signal?: AbortSignal) =>
      read(
        withQuery(base(schoolId) + '/news', { after }),
        z.object({ items: z.array(newsItem) }),
        { signal },
      ),
    map: (schoolId: string, signal?: AbortSignal) =>
      read(base(schoolId) + '/map', map, { signal }),
    // `near` chỉ đi trong thân yêu cầu, dùng một lần để lọc (docs/api/campus.md).
    searchPlaces: (schoolId: string, body: PlaceSearch, signal?: AbortSignal) =>
      read(base(schoolId) + '/places/search', z.array(place), {
        ...json(body),
        signal,
      }),
    place: (schoolId: string, id: string, signal?: AbortSignal) =>
      read(base(schoolId) + '/places/' + segment(id), placeDetail, { signal }),
    reviewPlace: (
      schoolId: string,
      id: string,
      body: { rating: number; body: string },
    ) =>
      read(
        base(schoolId) + '/places/' + segment(id) + '/my-review',
        ok,
        json(body, 'PUT'),
      ),
    photos: (schoolId: string, id: string, signal?: AbortSignal) =>
      read(
        base(schoolId) + '/places/' + segment(id) + '/photos',
        z.array(photo),
        { signal },
      ),

    // Danh sách lưu riêng: chỉ chủ sở hữu đọc và sửa được.
    savedLists: (schoolId: string, after?: string, signal?: AbortSignal) =>
      read(
        withQuery(base(schoolId) + '/saved', { after }),
        z.array(savedList),
        {
          signal,
        },
      ),
    savedList: (
      schoolId: string,
      id: string,
      after?: string,
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(base(schoolId) + '/saved/' + segment(id), { after }),
        savedListDetail,
        { signal },
      ),
    createList: (schoolId: string, name: string) =>
      read(base(schoolId) + '/saved', savedList, json({ name })),
    renameList: (schoolId: string, id: string, name: string) =>
      read(
        base(schoolId) + '/saved/' + segment(id),
        savedList,
        json({ name }, 'PUT'),
      ),
    deleteList: (schoolId: string, id: string) =>
      read(base(schoolId) + '/saved/' + segment(id), ok, { method: 'DELETE' }),
    addSavedItem: (schoolId: string, listId: string, draft: SavedDraft) =>
      read(
        base(schoolId) + '/saved/' + segment(listId) + '/items',
        savedItem,
        json(draft),
      ),
    deleteSavedItem: (schoolId: string, listId: string, itemId: string) =>
      read(
        base(schoolId) +
          '/saved/' +
          segment(listId) +
          '/items/' +
          segment(itemId),
        ok,
        { method: 'DELETE' },
      ),
    suggestPlace: (schoolId: string, draft: PlaceDraft, placeId?: string) =>
      read(
        base(schoolId) + '/contributions',
        contribution,
        json(placeId ? { placeId, draft } : { draft }),
      ),
    // Quyền `MODERATE_PLACES`: đề xuất đang chờ, cũ nhất trước.
    contributions: (schoolId: string, after?: string, signal?: AbortSignal) =>
      read(
        withQuery(base(schoolId) + '/contributions', { after }),
        z.array(pendingContribution),
        { signal },
      ),
    decideContribution: (
      schoolId: string,
      id: string,
      outcome: 'approved' | 'rejected',
    ) =>
      read(
        base(schoolId) + '/contributions/' + segment(id) + '/decision',
        contribution,
        json({ outcome }, 'PUT'),
      ),
    // Quyền `MANAGE_CAMPUS_DATA`: vùng nhìn mặc định khi mở bản đồ của trường.
    setViewport: (schoolId: string, viewport: Viewport) =>
      read(base(schoolId) + '/map/viewport', ok, json(viewport, 'PUT')),
    // Quyền `MANAGE_CAMPUS_DATA`: tạo, bật, tắt, xoá nền bản đồ tự host.
    basemapBuilds: (schoolId: string, signal?: AbortSignal) =>
      read(base(schoolId) + '/map/basemaps', z.array(basemapBuild), {
        signal,
      }),
    createBasemapBuild: (
      schoolId: string,
      input: { bounds: Viewport; maxZoom: number },
    ) => read(base(schoolId) + '/map/basemaps', basemapBuild, json(input)),
    activateBasemap: (schoolId: string, buildId: string | null) =>
      read(base(schoolId) + '/map/basemap', ok, json({ buildId }, 'PUT')),
    deleteBasemapBuild: (schoolId: string, id: string) =>
      read(base(schoolId) + '/map/basemaps/' + segment(id), ok, {
        method: 'DELETE',
      }),
  };
}

export type CampusClient = ReturnType<typeof createCampusClient>;
