// Dữ liệu dev cho các tuyến campus (chỉ chạy khi NEXT_PUBLIC_LTT_FIXTURES=1).
// Hình dạng bám docs/api/campus.md để màn hình chạy y như với gateway thật.

import { fixtureBasemapBase } from '@/shared/config/env';

type Review = {
  id: string;
  version: number;
  anonymous: boolean;
  scores: Record<string, number>;
  body: string;
  publishedAt: string;
  reviewerName?: string;
  owner: string;
};

const criteria = ['clarity', 'support', 'fairness'];
const uuid = (n: number) =>
  '01948800-0000-4000-8000-' + String(n).padStart(12, '0');
const teachers = [
  ['Lê Thị Thu', 'Hoá học'],
  ['Nguyễn Văn An', 'Toán'],
  ['Trần Minh Khoa', 'Vật lý'],
  ['Phạm Ngọc Hân', 'Ngữ văn'],
  ['Võ Thanh Tâm', 'Tiếng Anh'],
  ['Đặng Hoài Nam', 'Sinh học'],
].map(([name, subject], index) => ({
  id: uuid(100 + index),
  name: name!,
  subject: subject!,
}));
const reviews = new Map<string, Review[]>(
  teachers.map(({ id }, index) => [
    id,
    index > 3
      ? []
      : [
          {
            id: uuid(200 + index),
            version: 1,
            anonymous: true,
            scores: { clarity: 5, fairness: 4, support: 5 },
            body: 'Giảng chậm và kỹ, hỏi lại bao nhiêu lần cô cũng giải thích. Bài tập về nhà hơi nhiều.',
            publishedAt: '2026-12-08T09:00:00Z',
            owner: 'someone',
          },
          {
            id: uuid(300 + index),
            version: 1,
            anonymous: false,
            reviewerName: 'Gia Huy',
            scores: { clarity: 4, fairness: 5, support: 4 },
            body: 'Chấm công bằng, có đáp án chi tiết sau mỗi bài kiểm tra.',
            publishedAt: '2026-12-05T02:00:00Z',
            owner: 'someone',
          },
        ],
  ]),
);
const categories = [
  ['Ăn sáng', 'sun', 'peach'],
  ['Ăn trưa', 'bowl', 'mint'],
  ['Ăn vặt', 'cookie', 'butter'],
  ['Đồ uống', 'cup', 'sky'],
].map(([name, iconKey, colourToken], index) => ({
  id: uuid(400 + index),
  name: name!,
  iconKey: iconKey!,
  colourToken: colourToken!,
}));
const school = { lng: 105.7835, lat: 10.0341 };
const scoreScale = {
  min: 1,
  max: 5,
  step: 1,
  aggregate: 'arithmetic_mean',
  rounding: 'half_up',
  decimals: 2,
  minReviewCount: 1,
};
const places = [
  ['Bánh mì cô Ba', 0, 15_000, 25_000, '6:00–9:30', 4.6, 0.0012, 0.0006],
  [
    'Cơm tấm Sân Trường',
    1,
    30_000,
    45_000,
    '10:30–13:30',
    4.3,
    -0.0021,
    0.0011,
  ],
  ['Trà tắc cổng sau', 3, 10_000, 20_000, '14:00–21:00', 4.8, 0.0004, -0.0018],
  [
    'Bánh tráng trộn chú Tư',
    2,
    15_000,
    30_000,
    '15:00–19:00',
    4.1,
    0.0031,
    0.0024,
  ],
  ['Bún bò Ngã Ba', 1, 35_000, 50_000, '6:00–13:00', 3.9, -0.0042, -0.0009],
  ['Xôi gà Bảy Hiền', 0, 20_000, 35_000, '5:30–9:00', null, 0.0016, -0.0033],
].map(([name, cat, min, max, hours, rating, dx, dy], index) => ({
  id: uuid(500 + index),
  categoryId: categories[cat as number]!.id,
  name: name as string,
  location: {
    lng: school.lng + (dx as number),
    lat: school.lat + (dy as number),
  },
  priceMin: min as number,
  priceMax: max as number,
  hours: hours as string,
  mediaIds: [] as string[],
  reviewCount: rating === null ? 0 : 12 + index * 3,
  rating: rating as number | null,
}));
const placeReviews = new Map<string, { rating: number; body: string }[]>(
  places.map(({ id, rating }) => [
    id,
    rating === null
      ? []
      : [
          {
            rating: 5,
            body: 'Đông nhưng ra món nhanh, giá hợp túi học sinh.',
          },
        ],
  ]),
);

function averages(list: Review[]) {
  const sums: Record<string, number> = {};
  for (const { scores } of list)
    for (const [key, value] of Object.entries(scores))
      sums[key] = (sums[key] ?? 0) + value;
  const result: Record<string, number> = {};
  for (const [key, sum] of Object.entries(sums))
    result[key] = Math.round((sum / list.length) * 10) / 10;
  return result;
}

function summary(teacher: (typeof teachers)[number]) {
  const list = reviews.get(teacher.id) ?? [];
  const avg = averages(list);
  const values = Object.values(avg);
  return {
    ...teacher,
    reviewCount: list.length,
    averages: avg,
    rating: values.length
      ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) /
        10
      : null,
  };
}

// Như máy chủ T13d: có `mine` theo phiên, tên chỉ khi người viết chọn công khai.
function publicReview(review: Review, viewer: string) {
  const { id, version, anonymous, scores, body, publishedAt } = review;
  return {
    id,
    version,
    anonymous,
    scores,
    body,
    publishedAt,
    mine: review.owner === viewer,
    ...(!anonymous && review.reviewerName
      ? { reviewerDisplayName: review.reviewerName }
      : {}),
  };
}
const distance = (a: { lng: number; lat: number }, b: typeof a) =>
  Math.hypot((a.lng - b.lng) * 109_500, (a.lat - b.lat) * 110_600);

type Saved = {
  id: string;
  owner: string;
  name: string;
  items: {
    id: string;
    type: 'teacher' | 'place' | 'pin';
    targetId: string | null;
    label: string | null;
    coordinates: { lng: number; lat: number } | null;
    note: string | null;
  }[];
};
// Giữ qua lần tải lại trang trong cùng tab, như dữ liệu thật trên máy chủ.
const storeKey = 'ltt-fixture-campus-saved';
const savedLists: Saved[] = JSON.parse(
  (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(storeKey)) ||
    '[]',
);
const persist = () =>
  sessionStorage.setItem(storeKey, JSON.stringify(savedLists));
let counter = 1000 + Math.floor(Math.random() * 1_000_000);
const nextId = () => uuid(counter++);
// Ảnh dev là SVG data URL để không gọi ra mạng.
const swatch = (hue: number) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="540"><rect width="100%" height="100%" fill="hsl(${hue} 70% 75%)"/><circle cx="360" cy="270" r="120" fill="hsl(${hue} 60% 55%)"/></svg>`,
  );
const assets = new Map<
  string,
  { state: 'queued' | 'ready'; hue: number; blob?: string; video?: boolean }
>();
/** Bản xem trước địa điểm cho trang khách (guest-wire.ts). */
export function guestPlace(id: string) {
  const place = places.find((item) => item.id === id);
  if (!place) return null;
  const { name, hours, priceMin, priceMax, rating, reviewCount } = place;
  return { id, name, hours, priceMin, priceMax, rating, reviewCount };
}

/** Tạo sẵn một ảnh đã xử lý xong (dùng cho dữ liệu thử của tính năng khác). */
export function seedAsset(hue: number) {
  const id = nextId();
  assets.set(id, { state: 'ready', hue });
  return id;
}

export const fixtureStorageHost = 'storage.fixtures.invalid';

/** Giữ tệp vừa PUT lên kho giả để xem lại đúng ảnh, video đã nén. */
export function storeFixtureUpload(path: string, body: unknown) {
  const asset = assets.get(path.slice(1));
  if (!asset || !(body instanceof Blob)) return;
  asset.blob = URL.createObjectURL(body);
  asset.video = body.type === 'video/mp4';
}

/** Tệp gốc đã tải lên trong chế độ thử (blob: URL), nếu có. */
export function fixtureUpload(id: string) {
  const asset = assets.get(id);
  return asset?.blob ? { url: asset.blob, video: asset.video === true } : null;
}

export function assetStatus(id: string) {
  const asset = assets.get(id);
  if (!asset) return null;
  // Mỗi lần hỏi lại thì ảnh "xử lý" xong, để giao diện đi qua trạng thái chờ.
  const state = asset.state;
  asset.state = 'ready';
  return {
    id,
    state,
    scanStatus: 'skipped',
    blurhash: null,
    variants:
      state === 'ready'
        ? [{ width: 720, height: 540, url: asset.blob ?? swatch(asset.hue) }]
        : [],
  };
}

/** Phiếu, PUT và báo xong của Media trong chế độ dữ liệu thử. */
export function fakeMedia(
  path: string,
  method: string,
  body: Record<string, unknown> = {},
): Response | null {
  // Giới hạn video theo mặc định của backend. Đặt
  // `localStorage['ltt-fixture-story-video'] = 'off'` để thử khi quản trị tắt.
  if (path === '/api/media/story-video-options' && method === 'GET')
    return Response.json({
      enabled: localStorage.getItem('ltt-fixture-story-video') !== 'off',
      maxBytes: 12 * 1024 * 1024,
      maxSeconds: 15,
      maxLongEdge: 1080,
      maxFps: 60,
      maxBitrateKbps: 8000,
    });
  if (path === '/api/media/tickets' && method === 'POST') {
    const id = nextId();
    assets.set(id, { state: 'queued', hue: (counter * 47) % 360 });
    return Response.json({
      id,
      url: 'https://' + fixtureStorageHost + '/' + id,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      headers: {
        'content-type':
          typeof body.type === 'string' ? body.type : 'image/webp',
        'content-length': String(body.bytes ?? 1),
        'if-none-match': '*',
      },
    });
  }
  const done = /^\/api\/media\/tickets\/([^/]+)\/complete$/u.exec(path);
  const read = /^\/api\/media\/assets\/([^/]+)$/u.exec(path);
  const id = done?.[1] ?? read?.[1];
  if (!id) return null;
  if (done) assets.get(id)!.state = 'queued';
  const status = assetStatus(id);
  return status
    ? Response.json(status)
    : Response.json({ code: 'not_found' }, { status: 404 });
}

type PendingDraft = {
  categoryId: string;
  name: string;
  location: { lat: number; lng: number };
  priceMin: number;
  priceMax: number;
  hours: string;
  mediaIds: string[];
};
let viewport = {
  west: school.lng - 0.01,
  south: school.lat - 0.008,
  east: school.lng + 0.01,
  north: school.lat + 0.008,
};
// Nền bản đồ tạo trong trang quản trị: bản đang chờ thành "sẵn sàng" sau vài
// giây để thử luồng theo dõi; URL trỏ về nền mẫu nếu có.
type FixtureBuild = {
  id: string;
  bounds: typeof viewport;
  maxZoom: number;
  status: 'queued' | 'running' | 'ready' | 'failed';
  failure: string | null;
  tileCount: number | null;
  bytes: number | null;
  source: string | null;
  createdAt: string;
  finishedAt: string | null;
  tilesUrl: string | null;
  assetsUrl: string | null;
};
const builds: FixtureBuild[] = [];
let activeBuild: string | null = null;
function advanceBuilds() {
  const now = Date.now();
  for (const build of builds) {
    const age = now - Date.parse(build.createdAt);
    if (build.status === 'queued' && age > 1500) build.status = 'running';
    if (build.status === 'running' && age > 5000) {
      const base = fixtureBasemapBase || 'https://cdn.example/basemap/demo';
      Object.assign(build, {
        status: 'ready',
        tileCount: 1_240,
        bytes: 3_400_000,
        source: 'https://build.protomaps.com/20261213.pmtiles',
        finishedAt: new Date().toISOString(),
        tilesUrl: base + '/tiles.pmtiles',
        assetsUrl: base,
      });
    }
  }
}
function buildView(build: FixtureBuild) {
  return { ...build, active: build.id === activeBuild };
}
// Một đề xuất mẫu để màn duyệt quán có dữ liệu ngay khi mở.
const pending: {
  id: string;
  placeId: string | null;
  status: 'pending';
  draft: PendingDraft;
}[] = [
  {
    id: uuid(799),
    placeId: null,
    status: 'pending',
    draft: {
      categoryId: categories[2]!.id,
      name: 'Xôi gà cô Tư',
      location: { lat: school.lat + 0.0021, lng: school.lng - 0.0034 },
      priceMin: 15_000,
      priceMax: 30_000,
      hours: '6:00–9:00',
      mediaIds: [],
    },
  },
];

/** Trả Response nếu đường dẫn thuộc campus, ngược lại trả null. */
export function fakeCampus(
  path: string,
  method: string,
  query: URLSearchParams,
  body: unknown,
  viewer: string,
): Response | null {
  const match = /^\/api\/v1\/campus\/[^/]+(\/.*)$/u.exec(path);
  if (!match) return null;
  const route = match[1]!;
  const notFound = () =>
    Response.json({ code: 'p1.not_found' }, { status: 404 });

  // Đặt `localStorage['ltt-fixture-timetable'] = 'off'` để thử khi trường chưa mở lịch học.
  if (route === '/timetable/me' && method === 'GET') {
    if (localStorage.getItem('ltt-fixture-timetable') === 'off')
      return notFound();
    return Response.json(fixtureTimetable(new Date()));
  }
  if (route === '/news' && method === 'GET') {
    if (localStorage.getItem('ltt-fixture-news') === 'off') return notFound();
    return Response.json({ items: query.get('after') ? [] : schoolNews });
  }

  if (route === '/teachers' && method === 'GET') {
    const name = (query.get('name') ?? '').toLowerCase();
    const subject = query.get('subject');
    return Response.json(
      teachers
        .filter(
          (t) =>
            (!name ||
              (t.name + ' ' + t.subject).toLowerCase().includes(name)) &&
            (!subject || t.subject === subject),
        )
        .map(summary),
    );
  }
  const teacherMatch = /^\/teachers\/([^/]+)(\/my-review)?$/u.exec(route);
  if (teacherMatch) {
    const teacher = teachers.find(({ id }) => id === teacherMatch[1]);
    if (!teacher) return notFound();
    const list = reviews.get(teacher.id)!;
    if (teacherMatch[2] && method === 'PUT') {
      const input = body as Omit<Review, 'id' | 'version' | 'owner'>;
      const existing = list.find(({ owner }) => owner === viewer);
      const review: Review = {
        id:
          existing?.id ??
          uuid(700 + list.length + teachers.indexOf(teacher) * 10),
        version: (existing?.version ?? 0) + 1,
        anonymous: existing?.anonymous ?? input.anonymous,
        scores: input.scores,
        body: input.body,
        publishedAt: new Date(
          Math.floor(Date.now() / 600_000) * 600_000,
        ).toISOString(),
        ...((existing?.anonymous ?? input.anonymous)
          ? {}
          : { reviewerName: 'Khánh Linh' }),
        owner: viewer,
      };
      if (existing) list.splice(list.indexOf(existing), 1, review);
      else list.unshift(review);
      return Response.json(publicReview(review, viewer));
    }
    const mine = list.find(({ owner }) => owner === viewer);
    return Response.json({
      ...summary(teacher),
      criteria,
      scoreMin: 1,
      scoreMax: 5,
      reviews: list.map((item) => publicReview(item, viewer)),
      myReview: mine ? publicReview(mine, viewer) : null,
    });
  }
  if (route === '/map') {
    advanceBuilds();
    const active = builds.find(({ id }) => id === activeBuild);
    const tiles =
      active?.tilesUrl ??
      (fixtureBasemapBase ? fixtureBasemapBase + '/tiles.pmtiles' : '');
    return Response.json({
      viewport,
      categories,
      labels: [],
      scoreScale,
      basemap: {
        tilesUrl: tiles,
        assetsUrl: active?.assetsUrl ?? fixtureBasemapBase ?? '',
        maxZoom: 19,
        focusZoom: 17,
      },
    });
  }
  if (route === '/map/basemaps' && method === 'GET') {
    advanceBuilds();
    return Response.json(
      [...builds].reverse().map((build) => buildView(build)),
    );
  }
  if (route === '/map/basemaps' && method === 'POST') {
    if (
      builds.some(({ status }) => status === 'queued' || status === 'running')
    )
      return Response.json({ code: 'p1.conflict' }, { status: 409 });
    const input = body as { bounds: typeof viewport; maxZoom: number };
    const build: FixtureBuild = {
      id: uuid(900 + builds.length),
      bounds: input.bounds,
      maxZoom: input.maxZoom,
      status: 'queued',
      failure: null,
      tileCount: null,
      bytes: null,
      source: null,
      createdAt: new Date().toISOString(),
      finishedAt: null,
      tilesUrl: null,
      assetsUrl: null,
    };
    builds.push(build);
    return Response.json(buildView(build));
  }
  if (route === '/map/basemap' && method === 'PUT') {
    const { buildId } = body as { buildId: string | null };
    if (
      buildId &&
      !builds.some(({ id, status }) => id === buildId && status === 'ready')
    )
      return notFound();
    activeBuild = buildId;
    return Response.json({ ok: true });
  }
  const basemapBuild = /^\/map\/basemaps\/([^/]+)$/u.exec(route);
  if (basemapBuild && method === 'DELETE') {
    const index = builds.findIndex(({ id }) => id === basemapBuild[1]);
    if (index < 0) return notFound();
    if (activeBuild === basemapBuild[1] || builds[index]!.status === 'running')
      return Response.json({ code: 'p1.conflict' }, { status: 409 });
    builds.splice(index, 1);
    return Response.json({ ok: true });
  }
  if (route === '/places/search' && method === 'POST') {
    const filter = body as {
      categoryId?: string;
      maxPrice?: number;
      minRating?: number;
      near?: { lng: number; lat: number; meters: number };
    };
    return Response.json(
      places
        .filter(
          (p) =>
            (!filter.categoryId || p.categoryId === filter.categoryId) &&
            (filter.maxPrice === undefined || p.priceMin <= filter.maxPrice) &&
            (filter.minRating === undefined ||
              (p.rating ?? 0) >= filter.minRating) &&
            (!filter.near ||
              distance(p.location, filter.near) <= filter.near.meters),
        )
        .map((p) => ({
          ...p,
          reviewCount: placeReviews.get(p.id)!.length + p.reviewCount,
        })),
    );
  }
  const placeMatch = /^\/places\/([^/]+)(\/my-review)?$/u.exec(route);
  if (placeMatch) {
    const place = places.find(({ id }) => id === placeMatch[1]);
    if (!place) return notFound();
    const list = placeReviews.get(place.id)!;
    if (placeMatch[2] && method === 'PUT') {
      list.unshift(body as { rating: number; body: string });
      return Response.json({ ok: true });
    }
    return Response.json({ ...place, reviews: list, scoreScale });
  }
  const photoMatch = /^\/places\/([^/]+)\/photos$/u.exec(route);
  if (photoMatch) {
    const place = places.find(({ id }) => id === photoMatch[1]);
    if (!place) return notFound();
    const ids = place.mediaIds.length
      ? place.mediaIds
      : places.indexOf(place) < 3
        ? [0, 1, 2].map((n) => 'seed-' + place.id + '-' + n)
        : [];
    return Response.json(
      ids.map((id, n) => ({
        id: id.startsWith('seed-')
          ? uuid(600 + places.indexOf(place) * 3 + n)
          : id,
        state: 'ready',
        scanStatus: 'skipped',
        blurhash: null,
        variants: [
          {
            width: 720,
            height: 540,
            url: swatch((places.indexOf(place) * 60 + n * 25) % 360),
          },
        ],
      })),
    );
  }
  if (route === '/saved' && method === 'GET')
    return Response.json(
      savedLists
        .filter(({ owner }) => owner === viewer)
        .map(({ id, name }) => ({ id, name })),
    );
  if (route === '/saved' && method === 'POST') {
    const list = {
      id: nextId(),
      owner: viewer,
      name: (body as { name: string }).name,
      items: [],
    };
    savedLists.push(list);
    persist();
    return Response.json({ id: list.id, name: list.name });
  }
  const savedMatch = /^\/saved\/([^/]+)(?:\/items(?:\/([^/]+))?)?$/u.exec(
    route,
  );
  if (savedMatch) {
    const list = savedLists.find(
      ({ id, owner }) => id === savedMatch[1] && owner === viewer,
    );
    if (!list) return notFound();
    const isItems = route.includes('/items');
    if (!isItems && method === 'GET')
      return Response.json({ id: list.id, name: list.name, items: list.items });
    if (!isItems && method === 'PUT') {
      list.name = (body as { name: string }).name;
      persist();
      return Response.json({ id: list.id, name: list.name });
    }
    if (!isItems && method === 'DELETE') {
      savedLists.splice(savedLists.indexOf(list), 1);
      persist();
      return Response.json({ ok: true });
    }
    if (isItems && method === 'POST') {
      const draft = body as {
        type: 'teacher' | 'place' | 'pin';
        targetId?: string;
        label?: string;
        coordinates?: { lng: number; lat: number };
        note?: string;
      };
      const item = {
        id: nextId(),
        type: draft.type,
        targetId: draft.targetId ?? null,
        label: draft.label ?? null,
        coordinates: draft.coordinates ?? null,
        note: draft.note ?? null,
      };
      list.items.push(item);
      persist();
      return Response.json(item);
    }
    if (isItems && method === 'DELETE') {
      list.items = list.items.filter(({ id }) => id !== savedMatch[2]);
      persist();
      return Response.json({ ok: true });
    }
  }
  if (route === '/contributions' && method === 'POST') {
    const input = body as { placeId?: string; draft: PendingDraft };
    const row = {
      id: uuid(800 + Math.floor(Math.random() * 1000)),
      placeId: input.placeId ?? null,
      status: 'pending' as const,
    };
    pending.push({ ...row, draft: input.draft });
    return Response.json(row);
  }
  if (route === '/contributions' && method === 'GET')
    return Response.json(pending);
  const decision = /^\/contributions\/([^/]+)\/decision$/u.exec(route);
  if (decision && method === 'PUT') {
    const index = pending.findIndex(({ id }) => id === decision[1]);
    if (index < 0) return notFound();
    const [row] = pending.splice(index, 1);
    const outcome = (body as { outcome: 'approved' | 'rejected' }).outcome;
    return Response.json({
      id: row!.id,
      placeId: row!.placeId,
      status: outcome,
    });
  }
  if (route === '/map/viewport' && method === 'PUT') {
    viewport = body as typeof viewport;
    return Response.json({ ok: true });
  }
  return notFound();
}

// Lịch học mẫu của lớp 11A3: sáng 5 tiết 45 phút, nghỉ giữa tiết 5 phút, ra chơi sau tiết 3.
const periodStarts = ['07:00', '07:50', '08:40', '09:45', '10:35'];
const subjectsByDay: Record<number, string[]> = {
  1: ['Chào cờ', 'Toán', 'Toán', 'Văn', 'Anh'],
  2: ['Lý', 'Hoá', 'Hoá', 'Sinh', 'Sử'],
  3: ['Văn', 'Văn', 'Toán', 'Thể dục', 'Tin'],
  4: ['Anh', 'Anh', 'Lý', 'Địa', 'GDCD'],
  5: ['Toán', 'Hoá', 'Văn', 'Lý', 'Sinh hoạt'],
  6: ['Công nghệ', 'Toán', 'Anh', 'Quốc phòng'],
};
const pad = (value: number) => String(value).padStart(2, '0');
const addMinutes = (time: string, minutes: number) => {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const total = h * 60 + m + minutes;
  return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
};
const fixtureLessons = Object.entries(subjectsByDay).flatMap(([day, list]) =>
  list.map((subject, index) => ({
    day: Number(day),
    period: index + 1,
    subject,
    start: periodStarts[index]!,
    end: addMinutes(periodStarts[index]!, 45),
    room: 'P.' + (301 + index),
  })),
);
const isoDay = (date: Date) => ((date.getDay() + 6) % 7) + 1;
const localDate = (date: Date) =>
  date.getFullYear() +
  '-' +
  pad(date.getMonth() + 1) +
  '-' +
  pad(date.getDate());

function fixtureTimetable(now: Date) {
  const clock = pad(now.getHours()) + ':' + pad(now.getMinutes());
  const today = fixtureLessons.filter((lesson) => lesson.day === isoDay(now));
  let next: { date: string; lesson: (typeof fixtureLessons)[number] } | null =
    null;
  for (let offset = 0; offset < 8 && !next; offset += 1) {
    const day = new Date(now.getTime() + offset * 86_400_000);
    const lesson = fixtureLessons.find(
      (item) => item.day === isoDay(day) && (offset > 0 || item.start > clock),
    );
    if (lesson) next = { date: localDate(day), lesson };
  }
  return {
    items: [
      {
        classId: '01948800-0000-7000-8000-00000000a011',
        name: '11A3',
        version: {
          id: '01948800-0000-7000-8000-00000000b001',
          classId: '01948800-0000-7000-8000-00000000a011',
          effectiveFrom: '2026-09-05',
          lessons: fixtureLessons,
        },
        today,
        next,
      },
    ],
  };
}

const schoolNews = [
  {
    title: 'Lịch thi học kỳ I năm học 2026–2027',
    summary:
      'Khối 10, 11, 12 thi tập trung từ 28/12 đến 03/01. Học sinh xem phòng thi trên bảng tin tầng 1 từ thứ Sáu.',
    hours: 3,
    source: 'Trang trường',
  },
  {
    title: 'Hội thao chào mừng ngày 22/12',
    summary:
      'Các lớp đăng ký kéo co, bóng đá và nhảy bao bố với giáo viên chủ nhiệm trước thứ Tư tuần sau.',
    hours: 26,
    source: 'Đoàn trường',
  },
  {
    title: 'Thông báo nghỉ học chiều thứ Bảy',
    summary:
      'Trường tổ chức họp phụ huynh nên toàn trường nghỉ học buổi chiều. Buổi sáng học bình thường.',
    hours: 52,
    source: 'Trang trường',
  },
].map((item, index) => ({
  id: '01948800-0000-7000-8000-00000000e00' + (index + 1),
  title: item.title,
  summary: item.summary,
  url: index === 0 ? 'https://example.test/lich-thi' : null,
  publishedAt: new Date(Date.now() - item.hours * 3_600_000).toISOString(),
  source: item.source,
  accountId: null,
}));
