import { createHash, randomInt } from 'node:crypto';
import {
  campusRoutes,
  guestPlaceParams,
  guestPlacePreview,
  guestPlaceRoute,
  hasPermission,
  p1Failure,
} from '@ltt/contracts';
import type { PermissionName } from '@ltt/contracts';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type {
  FastifyRequest,
  ServiceDefinition,
  SettingsClient,
} from '@ltt/service-kit';
import type { z } from 'zod';
import { validScores, publicationTime } from '../domain/privacy.js';
import { CampusFailure, requireCampus } from '../application/failure.js';
import { basemaps } from '../infrastructure/basemaps.js';
import { schoolMap } from '../infrastructure/map.js';
import { countTiles } from '../infrastructure/pmtiles.js';
import { places } from '../infrastructure/places.js';
import { saved, withUser } from '../infrastructure/private-data.js';
import { teachers } from '../infrastructure/teachers.js';
import type { createUpstream } from '../infrastructure/upstream.js';

export function header(request: FastifyRequest, key: string) {
  const values = request.raw.headersDistinct?.[key];
  if (values) return values.length === 1 ? (values[0] ?? '') : '';
  const value = request.headers[key];
  return typeof value === 'string' ? value : '';
}

export function registerCampusRoutes(
  server: Parameters<ServiceDefinition['routes']>[0],
  db: ServiceDatabase,
  settings: Pick<SettingsClient, 'get'>,
  auth: ReturnType<typeof createUpstream>,
) {
  const teacher = teachers(db);
  const place = places(db);
  const map = schoolMap(db);
  const builds = basemaps(db);
  const lists = saved(db);
  const placeScale = (school: string) => ({
    ...settings.get('campus.review.scale', { school }),
    ...settings.get('campus.places.ratingPolicy', { school }),
  });
  type TeacherReview = Awaited<ReturnType<typeof teacher.review>>;
  async function namesFor(school: string, reviews: readonly TeacherReview[]) {
    const ids = reviews.flatMap((review) =>
      review.namedUserId ? [review.namedUserId] : [],
    );
    if (!ids.length) return new Map<string, string>();
    return auth
      .reviewerNames(school, ids)
      .catch(() => new Map<string, string>());
  }
  function publicReview(
    { namedUserId, ...review }: TeacherReview,
    names: ReadonlyMap<string, string>,
  ) {
    const reviewerDisplayName = namedUserId && names.get(namedUserId);
    return { ...review, ...(reviewerDisplayName && { reviewerDisplayName }) };
  }
  server.get(
    guestPlaceRoute.path,
    {
      exposeHeadRoute: false,
      config: {
        permission: guestPlaceRoute.permission,
        logFailureContext: false,
      },
    },
    async (request, reply) => {
      void reply.header('cache-control', 'no-store');
      const fail = (code: Parameters<typeof p1Failure>[0]) => {
        const body = p1Failure(code);
        return reply
          .code(body.status)
          .type('application/problem+json')
          .send(body);
      };
      try {
        if (
          (await auth.verifyService(
            header(request, 'x-service-token'),
            guestPlaceRoute,
          )) !== 'gateway'
        )
          return fail('p1.invalid_session');
        const parsed = guestPlaceParams.safeParse(request.params);
        if (!parsed.success) return fail('p1.not_found');
        const { id } = parsed.data;
        const school = parsed.data.schoolId.toLowerCase();
        if (
          !settings.get('release.campus', { school }) ||
          !settings.get('campus.places.enabled', { school })
        )
          return fail('p1.not_found');
        const row = await place.guestPreview(school, id, placeScale(school));
        return row ? guestPlacePreview.parse(row) : fail('p1.not_found');
      } catch {
        return fail('p1.unavailable');
      }
    },
  );
  const ok = { ok: true } as const;
  type Feature =
    | 'campus.teachers.enabled'
    | 'campus.places.enabled'
    | 'campus.saved.enabled';
  type Limits = ReturnType<typeof settings.get<'campus.api.limits'>>;
  type Context = {
    school: string;
    user: string;
    bits: bigint;
    limits: Limits;
    tx<T>(work: (tx: DbSession) => Promise<T>): Promise<T>;
  };
  function register<P extends { schoolId: string }, Q, B>(
    route: {
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      path: `/internal/${string}`;
      permission: PermissionName;
      params: z.ZodType<P>;
      query: z.ZodType<Q>;
      body: z.ZodType<B>;
      result: z.ZodType;
    },
    feature: Feature,
    handler: (c: Context, params: P, query: Q, body: B) => Promise<unknown>,
  ) {
    server.route({
      method: route.method,
      url: route.path,
      exposeHeadRoute: false,
      config: { permission: route.permission, logFailureContext: false },
      async handler(request, reply) {
        void reply.header('cache-control', 'no-store');
        try {
          requireCampus(
            (await auth.verifyService(
              header(request, 'x-service-token'),
              route,
            )) === 'gateway',
            'p1.invalid_session',
          );
          const p = route.params.safeParse(request.params ?? {});
          const q = route.query.safeParse(request.query ?? {});
          const b = route.body.safeParse(request.body ?? {});
          requireCampus(
            p.success && q.success && b.success,
            'p1.invalid_request',
          );
          const school = p.data.schoolId.toLowerCase();
          const scope = { school };
          requireCampus(
            settings.get('release.campus', scope) &&
              settings.get(feature, scope),
            'p1.not_found',
          );
          const { userId: user, bits } = await auth.authenticate(
            header(request, 'authorization'),
            request.id,
            school,
            route.permission,
          );
          const limits = settings.get('campus.api.limits', scope);
          const result = route.result.parse(
            await handler(
              {
                school,
                user,
                bits,
                limits,
                tx: (fn) => withUser(db, user, fn),
              },
              p.data,
              q.data,
              b.data,
            ),
          );
          if (
            (route.path === campusRoutes.teachers.path &&
              route.method === 'GET') ||
            route.path === campusRoutes.searchPlaces.path
          ) {
            const tag =
              '"' +
              createHash('sha256')
                .update(JSON.stringify(result))
                .digest('base64url') +
              '"';
            void reply.header('etag', tag);
            if (route.method === 'GET') {
              void reply.header('cache-control', 'private, no-cache');
              if (
                header(request, 'if-none-match')
                  .split(',')
                  .some(
                    (value) =>
                      value.trim() === '*' ||
                      value.trim().replace(/^W\//u, '') === tag,
                  )
              )
                return reply.code(304).send();
            }
          }
          return reply.send(result);
        } catch (error) {
          const problem = p1Failure(
            error instanceof CampusFailure ? error.code : 'p1.unavailable',
          );
          return reply
            .code(problem.status)
            .type('application/problem+json')
            .send(problem);
        }
      },
    });
  }
  const teacherFlag = 'campus.teachers.enabled';
  const placeFlag = 'campus.places.enabled';
  const savedFlag = 'campus.saved.enabled';
  function length(value: string | undefined, max: number) {
    requireCampus(
      value === undefined || value.length <= max,
      'p1.invalid_request',
    );
  }
  register(campusRoutes.teachers, teacherFlag, (c, _p, q) => {
    length(q.name, c.limits.name);
    length(q.subject, c.limits.name);
    return teacher.list(c.school, q, c.limits.page);
  });
  register(campusRoutes.teacher, teacherFlag, async (c, p, q) => {
    const scope = { school: c.school };
    const scale = settings.get('campus.review.scale', scope);
    const { reviews, myReview, ...detail } = await teacher.detail(
      c.school,
      p.id,
      c.user,
      q.after,
      c.limits.page,
      settings.get('campus.review.anonymity', scope).roundMinutes,
    );
    const names = await namesFor(
      c.school,
      myReview ? [...reviews, myReview] : reviews,
    );
    return {
      ...detail,
      reviews: reviews.map((review) => publicReview(review, names)),
      myReview: myReview && publicReview(myReview, names),
      criteria: settings.get('campus.review.criteria', scope),
      scoreMin: scale.min,
      scoreMax: scale.max,
    };
  });
  register(campusRoutes.createTeacher, teacherFlag, (c, _p, _q, b) => {
    length(b.name, c.limits.name);
    length(b.subject, c.limits.name);
    return teacher.save(c.school, b);
  });
  register(campusRoutes.updateTeacher, teacherFlag, (c, p, _q, b) => {
    length(b.name, c.limits.name);
    length(b.subject, c.limits.name);
    return teacher.save(c.school, b, p.id);
  });
  register(campusRoutes.reviewTeacher, teacherFlag, async (c, p, _q, b) => {
    const scope = { school: c.school };
    length(b.body, c.limits.text);
    requireCampus(
      !b.anonymous || hasPermission(c.bits, 'POST_ANONYMOUS'),
      'p1.forbidden',
    );
    requireCampus(
      validScores(
        b.scores,
        settings.get('campus.review.criteria', scope),
        settings.get('campus.review.scale', scope),
      ),
      'p1.invalid_request',
    );
    const policy = settings.get('campus.review.anonymity', scope);
    const delay =
      b.anonymous && settings.get('campus.review.randomDelay', scope)
        ? randomInt(1, policy.maxDelayMinutes + 1)
        : 0;
    const at = publicationTime(new Date(), delay);
    const review = await c.tx((tx) =>
      teacher.review(tx, c.school, p.id, c.user, b, at, policy.roundMinutes),
    );
    return publicReview(review, await namesFor(c.school, [review]));
  });
  register(campusRoutes.map, placeFlag, async (c) => {
    const basemap = settings.get('campus.map.basemap', { school: c.school });
    // Bản nền trường tự tạo và đang bật thắng URL nhập tay trong cài đặt.
    const active = await builds.active(c.school);
    return {
      ...(await map.get(c.school, c.limits.page)),
      scoreScale: placeScale(c.school),
      basemap: active ? { ...basemap, ...active } : basemap,
    };
  });
  register(campusRoutes.basemapBuilds, placeFlag, (c) =>
    builds.list(c.school, c.limits.page),
  );
  register(campusRoutes.createBasemapBuild, placeFlag, (c, _p, _q, b) => {
    const config = settings.get('campus.map.build');
    requireCampus(
      b.maxZoom <= config.maxZoom &&
        countTiles(b.bounds, 0, b.maxZoom) <= config.maxTiles,
      'p1.invalid_request',
    );
    return builds.create(c.school, b);
  });
  register(campusRoutes.activateBasemap, placeFlag, async (c, _p, _q, b) => {
    await builds.activate(c.school, b.buildId);
    return ok;
  });
  register(campusRoutes.deleteBasemapBuild, placeFlag, async (c, p) => {
    await builds.remove(c.school, p.id, auth.basemapDelete);
    return ok;
  });
  register(campusRoutes.viewport, placeFlag, async (c, _p, _q, b) => {
    await map.viewport(c.school, b);
    return ok;
  });
  register(campusRoutes.createCategory, placeFlag, (c, _p, _q, b) => {
    for (const value of Object.values(b)) length(value, c.limits.name);
    return map.category(c.school, b);
  });
  register(campusRoutes.updateCategory, placeFlag, (c, p, _q, b) => {
    for (const value of Object.values(b)) length(value, c.limits.name);
    return map.category(c.school, b, p.id);
  });
  register(campusRoutes.deleteCategory, placeFlag, async (c, p) => {
    await map.remove(c.school, p.id, 'category');
    return ok;
  });
  function validateLabel(
    c: Context,
    b: z.output<typeof campusRoutes.createLabel.body>,
  ) {
    length(b.label, c.limits.name);
    requireCampus(
      b.shape.type === 'point' ||
        b.shape.points.length <= c.limits.polygonPoints,
      'p1.invalid_request',
    );
  }
  register(campusRoutes.createLabel, placeFlag, (c, _p, _q, b) => {
    validateLabel(c, b);
    return map.label(c.school, b);
  });
  register(campusRoutes.updateLabel, placeFlag, (c, p, _q, b) => {
    validateLabel(c, b);
    return map.label(c.school, b, p.id);
  });
  register(campusRoutes.deleteLabel, placeFlag, async (c, p) => {
    await map.remove(c.school, p.id, 'label');
    return ok;
  });
  register(campusRoutes.searchPlaceNames, placeFlag, (c, _p, q) => {
    const max = settings.get('content.search.maxResults');
    const limit = Number(q.limit ?? max);
    requireCampus(limit <= max, 'p1.invalid_request');
    return place.searchNames(c.school, q.q, limit);
  });
  register(campusRoutes.searchPlaces, placeFlag, (c, _p, _q, b) => {
    requireCampus(
      !b.near || b.near.meters <= c.limits.radiusMeters,
      'p1.invalid_request',
    );
    return place.search(c.school, b, c.limits.page, placeScale(c.school));
  });
  register(campusRoutes.place, placeFlag, async (c, p, q) => {
    const scoreScale = placeScale(c.school);
    return {
      ...(await place.detail(
        c.school,
        p.id,
        q.after,
        c.limits.page,
        scoreScale,
      )),
      scoreScale,
    };
  });
  register(campusRoutes.photos, placeFlag, (c, p) =>
    place.photos(c.school, p.id, auth.loadPhotos),
  );
  register(campusRoutes.reviewPlace, placeFlag, async (c, p, _q, b) => {
    const scale = placeScale(c.school);
    requireCampus(
      b.rating >= scale.min &&
        b.rating <= scale.max &&
        (b.rating - scale.min) % scale.step === 0,
      'p1.invalid_request',
    );
    length(b.body, c.limits.text);
    await c.tx((tx) => place.review(tx, c.school, p.id, c.user, b));
    return ok;
  });
  register(campusRoutes.suggestPlace, placeFlag, (c, _p, _q, b) => {
    const { draft } = b;
    length(draft.name, c.limits.name);
    length(draft.hours, c.limits.text);
    requireCampus(
      draft.mediaIds.length <= c.limits.photos,
      'p1.invalid_request',
    );
    requireCampus(
      !draft.mediaIds.length || hasPermission(c.bits, 'ATTACH_MEDIA'),
      'p1.forbidden',
    );
    return c.tx((tx) =>
      place.suggest(tx, c.school, c.user, draft, auth.reservePhotos, b.placeId),
    );
  });
  register(campusRoutes.contributions, placeFlag, (c, _p, q) =>
    place.contributions(c.school, q.after, c.limits.page),
  );
  register(campusRoutes.decideContribution, placeFlag, (c, p, _q, b) =>
    db.transaction((tx) => place.decide(tx, c.school, p.id, b.outcome)),
  );
  register(campusRoutes.savedLists, savedFlag, (c, _p, q) =>
    lists.list(c.school, c.user, q.after, c.limits.page),
  );
  register(campusRoutes.savedList, savedFlag, (c, p, q) =>
    lists.get(c.school, p.id, c.user, q.after, c.limits.page),
  );
  register(campusRoutes.createList, savedFlag, (c, _p, _q, b) => {
    length(b.name, c.limits.name);
    return c.tx((tx) => lists.save(tx, c.school, c.user, b.name));
  });
  register(campusRoutes.renameList, savedFlag, (c, p, _q, b) => {
    length(b.name, c.limits.name);
    return c.tx((tx) => lists.save(tx, c.school, c.user, b.name, p.id));
  });
  register(campusRoutes.deleteList, savedFlag, async (c, p) => {
    await c.tx((tx) => lists.remove(tx, c.school, p.id, c.user));
    return ok;
  });
  function saveItem(
    c: Context,
    id: string,
    draft: z.output<typeof campusRoutes.addSavedItem.body>,
    itemId?: string,
  ) {
    length(draft.note, c.limits.text);
    if (draft.type === 'pin') length(draft.label, c.limits.name);
    return c.tx((tx) =>
      lists.saveItem(tx, c.school, id, c.user, draft, itemId),
    );
  }
  register(campusRoutes.addSavedItem, savedFlag, (c, p, _q, b) =>
    saveItem(c, p.id, b),
  );
  register(campusRoutes.updateSavedItem, savedFlag, (c, p, _q, b) =>
    saveItem(c, p.id, b, p.itemId),
  );
  register(campusRoutes.deleteSavedItem, savedFlag, async (c, p) => {
    await c.tx((tx) => lists.remove(tx, c.school, p.id, c.user, p.itemId));
    return ok;
  });
}
