import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import type { SettingsClient } from '@ltt/service-kit';
import type { SettingValue, schoolNewsSource } from '@ltt/contracts';
import type { z } from 'zod';
import { requireCampus } from '../application/failure.js';
import { fetchSchoolPage, robotsAllow } from './news-fetch.js';

type Source = z.infer<typeof schoolNewsSource>;
type Limits = SettingValue<'campus.news.limits'>;
type Entry = { title: string; summary: string; url: string; date: string };
type Frame = { tag: string; field?: keyof Entry; omit: boolean };
const fields = sql`id,title,summary,url,source,account_id AS "accountId",
  to_char(published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "publishedAt"`;
const hash = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const secondMs = 1000;
const kibibyte = 1024;
const voids = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

function clean(value: string, limit: number) {
  const entities: Record<string, string> = {
    amp: '&',
    quot: '"',
    apos: "'",
    lt: '<',
    gt: '>',
    nbsp: ' ',
  };
  return value
    .replace(
      /&(amp|quot|apos|lt|gt|nbsp);/gu,
      (_, entity: string) => entities[entity]!,
    )
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, limit);
}
function safeLink(value: string, base: URL) {
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port)
      return;
    url.hash = '';
    url.searchParams.sort();
    return url.href;
  } catch {
    return undefined;
  }
}

export function extractSchoolNews(
  document: string,
  source: Source,
  limits: Limits,
) {
  const stack: Frame[] = [];
  const result: Entry[] = [];
  let draft: Entry | undefined,
    root = -1;
  const base = new URL(source.url);
  function finish() {
    if (!draft) return;
    const title = clean(draft.title, limits.title);
    const url =
      draft.url.trim() &&
      safeLink(clean(draft.url, limits.responseKB * kibibyte), base);
    const date = Date.parse(draft.date.trim());
    if (title && url)
      result.push({
        title,
        url,
        summary: clean(draft.summary, limits.summary),
        date: Number.isFinite(date)
          ? new Date(date).toISOString()
          : new Date().toISOString(),
      });
    draft = undefined;
  }
  const feed = /^\s*(?:<\?xml[^>]*>\s*)?<(?:rss|feed)\b/iu.test(document);
  for (const token of document.matchAll(
    /<!--[\s\S]*?-->|<![^>]*>|<\/?[\w:-]+(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>|[^<]+|</gu,
  )) {
    const raw = token[0];
    if (raw.startsWith('<!')) continue;
    const tag = /^<(\/?)([\w:-]+)/u.exec(raw);
    if (!tag) {
      const top = stack.at(-1);
      if (draft && top?.field && !top.omit) {
        const field = top.field;
        const cap =
          field === 'summary'
            ? limits.summary
            : field === 'title'
              ? limits.title
              : limits.responseKB * kibibyte;
        if (draft[field].length < cap)
          draft[field] = (draft[field] + raw).slice(0, cap);
      }
      continue;
    }
    const name = tag[2]!.toLowerCase();
    if (tag[1]) {
      const index = stack.findLastIndex((frame) => frame.tag === name);
      if (index >= 0) {
        stack.length = index;
        if (draft && index <= root) finish();
        if (result.length >= limits.entries) break;
      }
      continue;
    }
    if (stack.length >= limits.depth)
      throw new Error('Nội dung HTML lồng quá sâu.');
    const attrs = new Map(
      [
        ...raw
          .slice(tag[0].length)
          .matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gu),
      ].map((attribute) => [
        attribute[1]!.toLowerCase(),
        attribute[2] ?? attribute[3] ?? attribute[4] ?? '',
      ]),
    );
    const match = (pattern?: string) =>
      pattern &&
      (pattern.startsWith('#')
        ? attrs.get('id') === pattern.slice(1)
        : pattern.startsWith('.')
          ? attrs.get('class')?.split(/\s+/u).includes(pattern.slice(1))
          : name === pattern.toLowerCase());
    const parent = stack.at(-1);
    const omit = !!parent?.omit || name === 'script' || name === 'style';
    if (!omit && !draft && match(source.selectors.item)) {
      draft = { title: '', summary: '', url: '', date: '' };
      root = stack.length;
    }
    let field = parent?.field;
    if (!omit && draft) {
      if (match(source.selectors.title)) field = 'title';
      else if (match(source.selectors.link)) {
        const href = attrs.get('href');
        if (href) draft.url = href;
        else field = 'url';
      } else if (match(source.selectors.summary)) field = 'summary';
      else if (match(source.selectors.date)) {
        draft.date = attrs.get('datetime') ?? '';
        if (!draft.date) field = 'date';
      }
    }
    if (!raw.endsWith('/>') && (!voids.has(name) || (feed && name === 'link')))
      stack.push({ tag: name, omit, ...(field && { field }) });
  }
  if (result.length < limits.entries) finish();
  return result;
}

export function schoolNews(db: ServiceDatabase) {
  function list(
    school: string,
    status: 'pending' | 'published',
    after: string | undefined,
    limit: number,
  ) {
    return db.execute(sql`SELECT ${fields} FROM school_news WHERE school_id = ${school} AND status = ${status}
      AND (${after ?? null}::uuid IS NULL OR id < ${after ?? null}) ORDER BY id DESC LIMIT ${limit}`);
  }
  async function publish(
    tx: DbSession,
    school: string,
    draft: {
      accountId: string;
      title: string;
      summary: string;
      url?: string | undefined;
    },
  ) {
    const [row] =
      await tx.execute(sql`INSERT INTO school_news (school_id,account_id,source,title,summary,url,published_at,status)
      VALUES (${school},${draft.accountId},'official',${draft.title},${draft.summary},${draft.url ?? null},statement_timestamp(),'published') RETURNING ${fields}`);
    return row;
  }
  async function decide(
    tx: DbSession,
    school: string,
    id: string,
    decision: 'published' | 'rejected',
  ) {
    const [row] =
      await tx.execute(sql`UPDATE school_news SET status = ${decision}
      WHERE school_id = ${school} AND id = ${id} AND account_id IS NULL AND status IN ('pending',${decision}) RETURNING id`);
    requireCampus(row, 'p1.not_found');
    return { ok: true };
  }
  async function health(school: string, sources: Source[]) {
    const rows = await db.execute<{ source: string }>(sql`SELECT source,state,
      to_char(original_attempt AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastAttempt",
      to_char(last_success AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "lastSuccess",
      to_char(next_attempt AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "nextAttempt"
      FROM school_news_crawls WHERE school_id = ${school}`);
    const status = new Map(rows.map((row) => [row.source, row]));
    return sources.map(
      ({ id }) =>
        status.get(id) ?? {
          source: id,
          state: 'pending',
          lastAttempt: null,
          lastSuccess: null,
          nextAttempt: null,
        },
    );
  }
  return { list, publish, decide, health };
}

export async function crawlSchoolNews(
  db: ServiceDatabase,
  settings: SettingsClient,
  signal: AbortSignal,
  failed: () => void,
) {
  while (!signal.aborted) {
    const limits = settings.get('campus.news.limits');
    for (const school of settings.explicitSchools('campus.news.sources')) {
      const scope = { school };
      if (
        !settings.get('release.campus', scope) ||
        !settings.get('campus.news.enabled', scope) ||
        !settings.get('campus.news.crawlerEnabled', scope)
      )
        continue;
      for (const source of settings.get('campus.news.sources', scope)) {
        if (!source.enabled || signal.aborted) continue;
        try {
          await collect(
            db,
            school,
            source,
            limits,
            signal,
            settings.get('campus.news.requireReview', scope),
          );
        } catch {
          if (!signal.aborted) failed();
        }
      }
    }
    await delay(limits.pollSeconds * secondMs, undefined, { signal });
  }
}

async function collect(
  db: ServiceDatabase,
  school: string,
  source: Source,
  limits: Limits,
  signal: AbortSignal,
  review: boolean,
) {
  const url = new URL(source.url);
  const state = await db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO school_news_crawls (school_id,source,source_url) VALUES (${school},${source.id},${source.url})
      ON CONFLICT (school_id,source) DO UPDATE SET source_url = excluded.source_url, etag = NULL, modified = NULL,
        next_attempt = statement_timestamp() WHERE school_news_crawls.source_url <> excluded.source_url`);
    const [eligible] = await tx.execute(sql`SELECT 1 FROM school_news_crawls
      WHERE school_id = ${school} AND source = ${source.id} AND next_attempt <= statement_timestamp() FOR UPDATE SKIP LOCKED`);
    if (!eligible) return;
    const [origin] =
      await tx.execute(sql`INSERT INTO school_news_origins VALUES (${url.origin},
      statement_timestamp() + make_interval(secs => ${2 * (limits.originSeconds + limits.requestSeconds)}))
      ON CONFLICT (origin) DO UPDATE SET next_attempt = excluded.next_attempt
      WHERE school_news_origins.next_attempt <= statement_timestamp() RETURNING origin`);
    if (!origin) return;
    const [row] = await tx.execute<{
      etag: string | null;
      modified: string | null;
    }>(sql`
      UPDATE school_news_crawls SET original_attempt = statement_timestamp(),
        next_attempt = statement_timestamp() + make_interval(mins => ${source.intervalMinutes})
      WHERE school_id = ${school} AND source = ${source.id} RETURNING etag,modified`);
    return row;
  });
  if (!state) return;
  const requestSignal = () =>
    AbortSignal.any([
      signal,
      AbortSignal.timeout(limits.requestSeconds * secondMs),
    ]);
  const cap = limits.responseKB * kibibyte;
  const setState = (status: 'ok' | 'blocked' | 'error') =>
    db.execute(sql`UPDATE school_news_crawls SET state = ${status}
    WHERE school_id = ${school} AND source = ${source.id} AND source_url = ${source.url}`);
  try {
    const robots = await fetchSchoolPage(
      new URL('/robots.txt', url),
      cap,
      requestSignal(),
    );
    if (!(
      robots.status === 404 ||
      robots.status === 410 ||
      (robots.status === 200 &&
        robotsAllow(robots.text, url.pathname + url.search))
    )) {
      await setState('blocked');
      return;
    }
    await delay(limits.originSeconds * secondMs, undefined, { signal });
    const page = await fetchSchoolPage(url, cap, requestSignal(), {
      ...(state.etag && { 'if-none-match': state.etag }),
      ...(state.modified && { 'if-modified-since': state.modified }),
    });
    if (page.status !== 200 && page.status !== 304) {
      await setState('error');
      return;
    }
    const items =
      page.status === 200 ? extractSchoolNews(page.text, source, limits) : [];
    await db.transaction(async (tx) => {
      for (const item of items)
        await tx.execute(sql`INSERT INTO school_news
        (school_id,source,title,summary,url,url_hash,content_hash,published_at,status)
        VALUES (${school},${source.id},${item.title},${item.summary},${item.url},${hash(item.url)},
          ${hash(JSON.stringify([item.title, item.summary]))},${item.date},${review ? 'pending' : 'published'}) ON CONFLICT DO NOTHING`);
      await tx.execute(sql`UPDATE school_news_crawls SET state = 'ok', last_success = statement_timestamp(),
        etag = ${page.headers.etag ?? state.etag}, modified = ${page.headers['last-modified'] ?? state.modified}
        WHERE school_id = ${school} AND source = ${source.id} AND source_url = ${source.url}`);
    });
  } catch (error) {
    if (!signal.aborted) await setState('error');
    throw error;
  }
}
