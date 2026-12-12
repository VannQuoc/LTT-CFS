import { sql, textSearch } from '@ltt/db-kit';
import type { ServiceDatabase } from '@ltt/db-kit';
import type { PgAudience } from '../../audience/infrastructure/pg-audience.js';
import { capabilities } from '../../accounts/domain/account-types.js';
import type { AccountType } from '../../accounts/domain/account-types.js';

export function communitySearch(
  db: ServiceDatabase,
  audience: Pick<PgAudience, 'loadDetails'>,
  searchable: (userId: string) => Promise<boolean>,
  maxCandidates: () => number,
) {
  async function accounts(actor: string, query: string, limit: number) {
    const term = query.replace(/^@/u, '');
    const { keys, blockedUserIds } = await audience.loadDetails(actor);
    const { matches, rank } = textSearch(
      sql`a.handle || ' ' || a.display_name`,
      term,
    );
    const candidates = await db.execute<{
      id: string;
      handle: string;
      displayName: string;
      userId: string | null;
      type: AccountType;
    }>(sql`
      SELECT a.id, a.handle, a.display_name AS "displayName", a.user_id AS "userId", a.type
      FROM accounts a
      WHERE a.status = 'active' AND ${matches}
        AND (a.user_id IS NULL OR NOT (a.user_id = ANY(${sql.param(blockedUserIds)}::uuid[])))
        AND CASE
          WHEN a.group_id IS NOT NULL THEN ('group:' || a.group_id || ':members') = ANY(${sql.param(keys)}::text[])
          WHEN a.school_id IS NOT NULL AND a.type <> 'personal' THEN ('school:' || a.school_id) = ANY(${sql.param(keys)}::text[])
          ELSE a.type = 'personal'
        END
      ORDER BY (a.handle = public.search_fold(${term})) DESC,
        (public.search_fold(a.display_name) = public.search_fold(${term})) DESC,
        ${rank}, a.id LIMIT ${maxCandidates()}
    `);
    const result: { id: string; handle: string; displayName: string }[] = [];
    for (
      let start = 0;
      start < candidates.length && result.length < limit;
      start += limit
    ) {
      const batch = candidates.slice(start, start + limit);
      const allowed = await Promise.all(
        batch.map(
          ({ type, userId }) =>
            capabilities(type).searchable === 'always' ||
            userId === actor ||
            (userId !== null && searchable(userId)),
        ),
      );
      for (const [index, { id, handle, displayName }] of batch.entries()) {
        if (allowed[index]) result.push({ id, handle, displayName });
      }
    }
    return result.slice(0, limit);
  }

  async function groups(actor: string, query: string, limit: number) {
    const { keys } = await audience.loadDetails(actor);
    const ids = keys.flatMap((key) => {
      const match = /^(?:school:([^:]+)|group:([^:]+):members)$/u.exec(key);
      return match ? [match[1] ?? match[2]] : [];
    });
    const { matches, rank } = textSearch(sql`g.name`, query);
    return db.execute(sql`
      SELECT g.id, g.name, g.school_id AS "schoolId" FROM groups g
      WHERE g.status = 'active' AND g.id = ANY(${sql.param(ids)}::uuid[]) AND ${matches}
      ORDER BY ${rank}, g.id LIMIT ${limit}
    `);
  }
  return { accounts, groups };
}
