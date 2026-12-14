import { createHash, randomInt } from 'node:crypto';
import {
  campusRoutes,
  timetableRoutes,
  timetableJsonCeiling,
  schoolNewsRoutes,
  basemapRoutes,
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
import { schoolMap } from '../infrastructure/map.js';
import { countTiles } from '../infrastructure/pmtiles.js';
import { places } from '../infrastructure/places.js';
import { saved, withUser } from '../infrastructure/private-data.js';
import { teachers } from '../infrastructure/teachers.js';
import {
  checkedLessons,
  readTimetableCsv,
  readTimetableRows,
  schoolClock,
  timetables,
} from '../infrastructure/timetable.js';
import { createTimetableXlsxReader } from '../infrastructure/timetable-xlsx.js';
import { schoolNews } from '../infrastructure/school-news.js';
import { auditMap, basemaps } from '../infrastructure/basemaps.js';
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
    | 'campus.news.enabled'
    | 'campus.timetable.enabled'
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
      ...(route.path === timetableRoutes.submit.path && {
        bodyLimit: timetableJsonCeiling,
      }),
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
  const timetableFlag = 'campus.timetable.enabled';
  const schedules = timetables(db);
  const readXlsx = createTimetableXlsxReader();
  const classAccess = async (
    c: Context,
    classId: string,
    roster = false,
    review = false,
  ) => {
    const result = await auth.classes({
      schoolId: c.school,
      actorId: c.user,
      classId,
      ...(roster && { roster: true as const }),
    });
    const group = result.classes[0];
    requireCampus(
      group &&
        (review || group.member || hasPermission(c.bits, 'MANAGE_CAMPUS_DATA')),
      'p1.not_found',
    );
    return result;
  };
  const clockFor = (date?: string) => {
    const current = schoolClock();
    return date && date !== current.date ? { date, time: '' } : current;
  };
  register(timetableRoutes.template, timetableFlag, async (c) =>
    settings.get('campus.timetable.template', { school: c.school }),
  );
  register(timetableRoutes.mine, timetableFlag, async (c, _p, q) => {
    const { classes } = await auth.classes({
      schoolId: c.school,
      actorId: c.user,
    });
    return {
      items: await Promise.all(
        classes.map(async ({ id, name }) => ({
          classId: id,
          name,
          ...(await schedules.read(c.school, id, clockFor(q.date))),
        })),
      ),
    };
  });
  register(timetableRoutes.current, timetableFlag, async (c, p, q) => {
    await classAccess(c, p.classId);
    return schedules.read(c.school, p.classId, clockFor(q.date));
  });
  register(timetableRoutes.versions, timetableFlag, async (c, p, q) => {
    await classAccess(c, p.classId);
    return {
      items: await schedules.history(
        c.school,
        p.classId,
        q.before,
        c.limits.page,
      ),
    };
  });
  register(timetableRoutes.submit, timetableFlag, async (c, p, _q, b) => {
    await classAccess(c, p.classId);
    const scope = { school: c.school };
    const rows = settings.get('campus.timetable.maxLessons', scope);
    const length = settings.get('campus.timetable.fieldLength', scope);
    const original =
      'csv' in b ? { csv: b.csv } : 'xlsx' in b ? { xlsx: b.xlsx } : undefined;
    let lessons;
    if ('lessons' in b) {
      lessons = checkedLessons(b.lessons, rows, length);
    } else {
      const format = 'csv' in b ? 'csv' : 'xlsx';
      requireCampus(
        settings.get(`campus.timetable.${format}Enabled`, scope),
        'p1.forbidden',
      );
      const template = settings.get('campus.timetable.template', scope);
      const bytes =
        settings.get('campus.timetable.maxFileMB', scope) * 1024 * 1024;
      lessons =
        'csv' in b
          ? readTimetableCsv(
              b.csv,
              settings.get('campus.timetable.delimiter', scope),
              template,
              bytes,
              rows,
              length,
            )
          : readTimetableRows(
              await readXlsx(
                b.xlsx,
                bytes,
                rows,
                length,
                template,
                settings.get('campus.timetable.xlsxBudget'),
              ),
              template,
              rows,
              length,
            );
    }
    return c.tx((tx) =>
      schedules.submit(
        tx,
        c.school,
        p.classId,
        c.user,
        { effectiveFrom: b.effectiveFrom, lessons },
        original
          ? async (targetId) => {
              const result = await auth.saveTimetableOriginal({
                schoolId: c.school,
                ownerId: c.user,
                targetId,
                ...original,
              });
              requireCampus(result.accepted, 'p1.unavailable');
            }
          : undefined,
      ),
    );
  });
  register(timetableRoutes.queue, timetableFlag, async (c, _p, q) => ({
    items: await schedules.queue(c.school, q.after, c.limits.page),
  }));
  register(timetableRoutes.decide, timetableFlag, async (c, p, _q, b) => {
    const entry = await schedules.find(c.school, p.id);
    requireCampus(entry, 'p1.not_found');
    const roster =
      entry.status === 'pending' &&
      b.decision === 'approved' &&
      settings.get('campus.timetable.notices', { school: c.school });
    const { recipients } = await classAccess(c, entry.classId, roster, true);
    return c.tx((tx) =>
      schedules.decide(tx, c.school, p.id, b.decision, recipients ?? []),
    );
  });
  register(timetableRoutes.original, timetableFlag, async (c, p) => {
    const entry = await schedules.find(c.school, p.id);
    requireCampus(
      entry?.status === 'approved' && entry.hasOriginal,
      'p1.not_found',
    );
    await classAccess(c, entry.classId);
    return auth.downloadTimetable(
      c.school,
      p.id,
      timetableRoutes.original.result,
    );
  });
  register(timetableRoutes.draftOriginal, timetableFlag, async (c, p) => {
    const entry = await schedules.find(c.school, p.id);
    requireCampus(entry?.hasOriginal, 'p1.not_found');
    return auth.downloadTimetable(
      c.school,
      p.id,
      timetableRoutes.draftOriginal.result,
    );
  });
  const newsFlag = 'campus.news.enabled';
  const news = schoolNews(db);
  const publicNews = schoolNewsRoutes.publicList;
  server.route({
    method: publicNews.method,
    url: publicNews.path,
    exposeHeadRoute: false,
    config: { permission: publicNews.permission, logFailureContext: false },
    async handler(request, reply) {
      void reply.header('cache-control', 'no-store');
      try {
        requireCampus(
          (await auth.verifyService(
            header(request, 'x-service-token'),
            publicNews,
          )) === 'gateway',
          'p1.invalid_session',
        );
        const params = publicNews.params.safeParse(request.params);
        const query = publicNews.query.safeParse(request.query);
        requireCampus(params.success && query.success, 'p1.invalid_request');
        const school = params.data.schoolId.toLowerCase();
        const scope = { school };
        requireCampus(
          settings.get('release.campus', scope) &&
            settings.get(newsFlag, scope) &&
            settings.get('campus.news.publicRead', scope),
          'p1.not_found',
        );
        return publicNews.result.parse({
          items: await news.list(
            school,
            'published',
            query.data.after,
            settings.get('campus.api.limits', scope).page,
          ),
        });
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
  register(schoolNewsRoutes.list, newsFlag, async (c, _p, q) => ({
    items: await news.list(c.school, 'published', q.after, c.limits.page),
  }));
  register(schoolNewsRoutes.queue, newsFlag, async (c, _p, q) => ({
    items: await news.list(c.school, 'pending', q.after, c.limits.page),
  }));
  register(schoolNewsRoutes.health, newsFlag, async (c) => ({
    items: await news.health(
      c.school,
      settings.get('campus.news.sources', { school: c.school }),
    ),
  }));
  register(schoolNewsRoutes.publish, newsFlag, async (c, _p, _q, b) => {
    const limits = settings.get('campus.news.limits');
    requireCampus(
      b.title.length <= limits.title && b.summary.length <= limits.summary,
      'p1.invalid_request',
    );
    requireCampus(
      await auth.schoolNewsAccount(c.user, c.school, b.accountId),
      'p1.forbidden',
    );
    return c.tx((tx) => news.publish(tx, c.school, b));
  });
  register(schoolNewsRoutes.decide, newsFlag, (c, p, _q, b) =>
    c.tx((tx) => news.decide(tx, c.school, p.id, b.decision)),
  );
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
    return builds.create(c.school, b, c.user);
  });
  register(campusRoutes.activateBasemap, placeFlag, async (c, _p, _q, b) => {
    await builds.activate(c.school, b.buildId, c.user);
    return ok;
  });
  register(campusRoutes.deleteBasemapBuild, placeFlag, async (c, p) => {
    await builds.remove(c.school, p.id, auth.basemapDelete, c.user);
    return ok;
  });
  register(campusRoutes.viewport, placeFlag, async (c, _p, _q, b) => {
    return c.tx(async (tx) => {
      await map.viewport(c.school, b, tx);
      await auditMap(tx, c.school, c.user, c.school, 'viewport.update');
      return ok;
    });
  });
  register(basemapRoutes.audit, placeFlag, async (c, _p, q) => ({
    items: await builds.audit(c.school, q.before, c.limits.page),
  }));
  register(campusRoutes.createCategory, placeFlag, (c, _p, _q, b) => {
    for (const value of Object.values(b)) length(value, c.limits.name);
    return c.tx(async (tx) => {
      const row = await map.category(c.school, b, undefined, tx);
      await auditMap(tx, c.school, c.user, row.id, 'category.create');
      return row;
    });
  });
  register(campusRoutes.updateCategory, placeFlag, (c, p, _q, b) => {
    for (const value of Object.values(b)) length(value, c.limits.name);
    return c.tx(async (tx) => {
      const row = await map.category(c.school, b, p.id, tx);
      await auditMap(tx, c.school, c.user, p.id, 'category.update');
      return row;
    });
  });
  register(campusRoutes.deleteCategory, placeFlag, (c, p) =>
    c.tx(async (tx) => {
      await map.remove(c.school, p.id, 'category', tx);
      await auditMap(tx, c.school, c.user, p.id, 'category.remove');
      return ok;
    }),
  );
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
    return c.tx(async (tx) => {
      const row = await map.label(c.school, b, undefined, tx);
      await auditMap(tx, c.school, c.user, row.id, 'label.create');
      return row;
    });
  });
  register(campusRoutes.updateLabel, placeFlag, (c, p, _q, b) => {
    validateLabel(c, b);
    return c.tx(async (tx) => {
      const row = await map.label(c.school, b, p.id, tx);
      await auditMap(tx, c.school, c.user, p.id, 'label.update');
      return row;
    });
  });
  register(campusRoutes.deleteLabel, placeFlag, (c, p) =>
    c.tx(async (tx) => {
      await map.remove(c.school, p.id, 'label', tx);
      await auditMap(tx, c.school, c.user, p.id, 'label.remove');
      return ok;
    }),
  );
  function editPlace(
    c: Context,
    draft: z.infer<typeof basemapRoutes.createPlace.body>,
    id?: string,
  ) {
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
    return c.tx(async (tx) => {
      const submission = await place.suggest(
        tx,
        c.school,
        c.user,
        draft,
        auth.reservePhotos,
        id,
      );
      const approved = await place.decide(
        tx,
        c.school,
        submission.id,
        'approved',
        false,
      );
      requireCampus(approved.placeId, 'p1.conflict');
      await auditMap(
        tx,
        c.school,
        c.user,
        approved.placeId,
        id ? 'place.update' : 'place.create',
      );
      return { id: approved.placeId };
    });
  }
  register(basemapRoutes.createPlace, placeFlag, (c, _p, _q, b) =>
    editPlace(c, b),
  );
  register(basemapRoutes.editPlace, placeFlag, (c, p, _q, b) =>
    editPlace(c, b, p.id),
  );
  register(basemapRoutes.removePlace, placeFlag, (c, p) =>
    c.tx(async (tx) => {
      await place.remove(tx, c.school, p.id);
      await auditMap(tx, c.school, c.user, p.id, 'place.remove');
      return ok;
    }),
  );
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
    c.tx(async (tx) => {
      const result = await place.decide(tx, c.school, p.id, b.outcome);
      await auditMap(
        tx,
        c.school,
        c.user,
        result.placeId ?? p.id,
        `place.contribution.${b.outcome}`,
      );
      return result;
    }),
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
