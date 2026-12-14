import { z } from 'zod';

const id = z.uuid();
const empty = z.strictObject({});
const school = z.strictObject({ schoolId: id });
const classroom = school.extend({ classId: id });
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
export const timetableXlsxBase64 = z.base64().min(1);
export const timetableFileMiBCeiling = 4;
// Sáu byte cho mỗi ký tự thoát JSON và phần bao quanh nội dung.
export const timetableJsonCeiling =
  timetableFileMiBCeiling * 1024 * 1024 * 6 + 1024;
export const timetableLesson = z.strictObject({
  day: z.int().min(1).max(7),
  period: z.int().positive(),
  subject: z.string().trim().min(1),
  start: time,
  end: time,
  room: z.string().trim().optional(),
});
export const timetableTemplate = z
  .strictObject({
    day: z.string().min(1),
    period: z.string().min(1),
    subject: z.string().min(1),
    start: z.string().min(1),
    end: z.string().min(1),
    room: z.string().min(1),
  })
  .refine(
    (fields) =>
      new Set(Object.values(fields)).size === Object.keys(fields).length,
  );
export const timetableDraft = z.union([
  z.strictObject({
    effectiveFrom: z.iso.date(),
    lessons: z.array(timetableLesson).min(1),
  }),
  z.strictObject({ effectiveFrom: z.iso.date(), csv: z.string().min(1) }),
  z.strictObject({ effectiveFrom: z.iso.date(), xlsx: timetableXlsxBase64 }),
]);
export const timetableVersion = z.strictObject({
  id,
  classId: id,
  effectiveFrom: z.iso.date(),
  lessons: z.array(timetableLesson),
});
const timetableResult = z.strictObject({
  version: timetableVersion.nullable(),
  today: z.array(timetableLesson),
  next: z.object({ date: z.iso.date(), lesson: timetableLesson }).nullable(),
});
const contribution = z.strictObject({
  id,
  classId: id,
  effectiveFrom: z.iso.date(),
  lessons: z.array(timetableLesson),
  status: z.enum(['pending', 'approved', 'rejected']),
  hasOriginal: z.boolean(),
});
function route<
  P extends z.ZodType,
  Q extends z.ZodType,
  B extends z.ZodType,
  R extends z.ZodType,
>(
  method: 'GET' | 'POST',
  path: string,
  permission: 'VIEW_SPACE' | 'MODERATE_PLACES',
  params: P,
  query: Q,
  body: B,
  result: R,
) {
  return {
    method,
    path: `/internal/v1/campus/:schoolId/timetable${path}` as const,
    publicPath: `/api/v1/campus/:schoolId/timetable${path}` as const,
    target: 'campus',
    callers: ['gateway'],
    permission,
    params,
    query,
    body,
    result,
  } as const;
}
const dateQuery = z.strictObject({ date: z.iso.date().optional() });
export const timetableRoutes = {
  template: route(
    'GET',
    '/template',
    'VIEW_SPACE',
    school,
    empty,
    empty,
    timetableTemplate,
  ),
  mine: route(
    'GET',
    '/me',
    'VIEW_SPACE',
    school,
    dateQuery,
    empty,
    z.strictObject({
      items: z.array(timetableResult.extend({ classId: id, name: z.string() })),
    }),
  ),
  current: route(
    'GET',
    '/classes/:classId',
    'VIEW_SPACE',
    classroom,
    dateQuery,
    empty,
    timetableResult,
  ),
  versions: route(
    'GET',
    '/classes/:classId/versions',
    'VIEW_SPACE',
    classroom,
    z.strictObject({ before: z.iso.date().optional() }),
    empty,
    z.strictObject({ items: z.array(timetableVersion) }),
  ),
  submit: route(
    'POST',
    '/classes/:classId/contributions',
    'VIEW_SPACE',
    classroom,
    empty,
    timetableDraft,
    contribution,
  ),
  queue: route(
    'GET',
    '/contributions',
    'MODERATE_PLACES',
    school,
    z.strictObject({ after: id.optional() }),
    empty,
    z.strictObject({ items: z.array(contribution) }),
  ),
  decide: route(
    'POST',
    '/contributions/:id/decision',
    'MODERATE_PLACES',
    school.extend({ id }),
    empty,
    z.strictObject({ decision: z.enum(['approved', 'rejected']) }),
    contribution,
  ),
  original: route(
    'GET',
    '/versions/:id/original',
    'VIEW_SPACE',
    school.extend({ id }),
    empty,
    empty,
    z.strictObject({ url: z.url() }),
  ),
  draftOriginal: route(
    'GET',
    '/contributions/:id/original',
    'MODERATE_PLACES',
    school.extend({ id }),
    empty,
    empty,
    z.strictObject({ url: z.url() }),
  ),
} as const;
export const campusClassesRoute = {
  method: 'POST',
  path: '/internal/v1/community/campus-classes',
  target: 'community',
  permission: 'SERVICE',
  callers: ['campus'],
} as const;
export const campusClassesInput = school.extend({
  actorId: id,
  classId: id.optional(),
  roster: z.literal(true).optional(),
});
export const campusClassesResult = z.strictObject({
  classes: z.array(
    z.strictObject({ id, name: z.string(), member: z.boolean() }),
  ),
  recipients: z.array(id).optional(),
});
const timetableOriginalOwner = school.extend({
  ownerId: id,
  targetId: id,
});
export const timetableOriginalInput = z.union([
  timetableOriginalOwner.extend({ csv: z.string() }),
  timetableOriginalOwner.extend({ xlsx: timetableXlsxBase64 }),
]);
export const timetableOriginalRead = z.strictObject({
  targetId: id,
  schoolId: id,
});
export const timetableSubject = 'campus.timetable.published.v1';
export const timetableNotice = z.strictObject({
  recipientId: id,
  schoolId: id,
  classId: id,
  versionId: id,
});
