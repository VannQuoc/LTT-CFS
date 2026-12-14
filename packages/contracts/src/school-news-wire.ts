import { z } from 'zod';

const id = z.uuid();
const empty = z.strictObject({});
const school = z.strictObject({ schoolId: id });
const url = z.url({ protocol: /^https$/u }).refine((value) => {
  const parsed = new URL(value);
  return !parsed.username && !parsed.password && !parsed.port;
});
const selector = z.string().regex(/^(?:[.#])?[a-z][\w-]*$/iu);
export const schoolNewsSource = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/u),
  url,
  enabled: z.boolean(),
  intervalMinutes: z.int().min(15).max(1440),
  selectors: z.strictObject({
    item: selector,
    title: selector,
    link: selector,
    summary: selector.optional(),
    date: selector.optional(),
  }),
});
export const schoolNewsSources = z
  .array(schoolNewsSource)
  .max(20)
  .refine(
    (sources) => new Set(sources.map(({ id }) => id)).size === sources.length,
  );
export const schoolNewsItem = z.strictObject({
  id,
  title: z.string(),
  summary: z.string(),
  url: url.nullable(),
  publishedAt: z.iso.datetime(),
  source: z.string(),
  accountId: id.nullable(),
});
function route<
  P extends z.ZodType,
  Q extends z.ZodType,
  B extends z.ZodType,
  R extends z.ZodType,
  Flag extends
    'VIEW_SPACE' | 'MANAGE_CAMPUS_DATA' | 'MODERATE_PLACES' | 'PUBLIC',
>(
  method: 'GET' | 'POST',
  path: string,
  permission: Flag,
  params: P,
  query: Q,
  body: B,
  result: R,
) {
  return {
    method,
    path: `/internal/v1/campus/:schoolId/news${path}` as const,
    publicPath: `/api/v1/campus/:schoolId/news${path}` as const,
    target: 'campus',
    callers: ['gateway'],
    permission,
    params,
    query,
    body,
    result,
  } as const;
}
const page = z.strictObject({ after: id.optional() });
const list = z.strictObject({ items: z.array(schoolNewsItem) });
export const schoolNewsRoutes = {
  list: route('GET', '', 'VIEW_SPACE', school, page, empty, list),
  publicList: route('GET', '/public', 'PUBLIC', school, page, empty, list),
  publish: route(
    'POST',
    '/official',
    'MANAGE_CAMPUS_DATA',
    school,
    empty,
    z.strictObject({
      accountId: id,
      title: z.string().trim().min(1),
      summary: z.string().trim().min(1),
      url: url.optional(),
    }),
    schoolNewsItem,
  ),
  queue: route('GET', '/review', 'MODERATE_PLACES', school, page, empty, list),
  decide: route(
    'POST',
    '/review/:id',
    'MODERATE_PLACES',
    school.extend({ id }),
    empty,
    z.strictObject({ decision: z.enum(['published', 'rejected']) }),
    z.strictObject({ ok: z.literal(true) }),
  ),
  health: route(
    'GET',
    '/health',
    'MANAGE_CAMPUS_DATA',
    school,
    empty,
    empty,
    z.strictObject({
      items: z.array(
        z.strictObject({
          source: z.string(),
          state: z.enum(['pending', 'ok', 'blocked', 'error']),
          lastAttempt: z.iso.datetime().nullable(),
          lastSuccess: z.iso.datetime().nullable(),
          nextAttempt: z.iso.datetime().nullable(),
        }),
      ),
    }),
  ),
} as const;
export const schoolNewsAccountRoute = {
  target: 'community',
  method: 'POST',
  path: '/internal/v1/community/school-news-account',
  permission: 'SERVICE',
  callers: ['campus'],
} as const;
export const schoolNewsAccountInput = school.extend({
  accountId: id,
  actorId: id,
});
export const schoolNewsAccountResult = z.strictObject({ allowed: z.boolean() });
