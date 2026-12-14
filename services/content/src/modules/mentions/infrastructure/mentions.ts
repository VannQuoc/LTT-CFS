import { randomUUID } from 'node:crypto';
import {
  activityEvent,
  communityRoutes,
  contentActivitySubjects,
  internalRoutes,
  mentionLookupBatchSize,
  mentionLookupResult,
} from '@ltt/contracts';
import type { mentionItem, mentionLookupQuery } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession } from '@ltt/db-kit';
import { createServiceTokenSigner } from '@ltt/service-kit';
import type { z } from 'zod';
import type { env } from '../../../env.js';

type Mention = z.output<typeof mentionItem>;
type Query = z.output<typeof mentionLookupQuery>;
type Lookup = (query: Query) => Promise<z.output<typeof mentionLookupResult>>;
type Kind = 'post' | 'comment';
type Binding = {
  id: string;
  accountId: string;
  userId: string;
  tokens: string[];
};

export function mentionTokens(body: string, limit: number) {
  const tokens = new Set<string>();
  for (const [token] of body.matchAll(
    /(?<![\p{L}\p{N}_.@])@[A-Za-z0-9][A-Za-z0-9_.]{1,28}[A-Za-z0-9](?![\p{L}\p{N}_]|\.[A-Za-z0-9_.])/gu,
  )) {
    const handle = token.slice(1).toLowerCase();
    if (handle === 'everyone' || handle.includes('..')) continue;
    if (tokens.size === limit) break;
    tokens.add(handle);
  }
  return [...tokens];
}

export function createMentionLookup(
  options: ReturnType<typeof env.read>,
  timeoutMs: () => number,
): Lookup {
  const route = communityRoutes.mentionLookup;
  const sign = createServiceTokenSigner('content', options.SERVICE_SIGNING_KEY);
  return async (query) => {
    if (!internalRoutes.allows(route.target, route, 'content'))
      throw new Error('Chưa cấu hình tuyến phân giải nhắc tên.');
    const response = await fetch(
      new URL(route.path, options.COMMUNITY_ORIGIN ?? 'http://community:3000'),
      {
        method: route.method,
        headers: {
          'content-type': 'application/json',
          'x-service-token': sign(route.target),
        },
        body: JSON.stringify(query),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs()),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Không phân giải được nhắc tên.');
    }
    return mentionLookupResult.parse(await response.json());
  };
}

export function lockMentionRecipient(tx: DbSession, userId: string) {
  return tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${'mention-recipient:' + userId}, 0))`,
  );
}

export class Mentions {
  readonly #lookup: Lookup;
  readonly #limit: () => number;

  constructor(lookup: Lookup, limit: () => number) {
    this.#lookup = lookup;
    this.#limit = limit;
  }

  async save(
    tx: DbSession,
    kind: Kind,
    itemId: string,
    actorId: string | null,
    body: string,
    editing = false,
  ) {
    const tokens = actorId ? mentionTokens(body, this.#limit()) : [];
    const column = kind === 'post' ? sql`post_id` : sql`comment_id`;
    const old = editing
      ? await tx.execute<Binding>(sql`
      SELECT id, account_id AS "accountId", user_id AS "userId", tokens
      FROM content_mentions WHERE ${column} = ${itemId}
    `)
      : [];
    if (!tokens.length && !old.length) return;

    const byToken = new Map(
      old.flatMap((row) => row.tokens.map((token) => [token, row] as const)),
    );
    const fresh = tokens.filter((token) => !byToken.has(token));
    if (actorId && fresh.length) {
      const resolved = await this.#lookup({
        entries: fresh.map((handle, key) => ({
          key,
          actorId,
          target: { handle },
        })),
      });
      for (const { key, id, userId } of resolved) {
        const token = fresh[key];
        if (token === undefined) continue;
        byToken.set(token, { id: '', accountId: id, userId, tokens: [] });
      }
    }

    const next = new Map<string, { userId: string; tokens: string[] }>();
    for (const token of tokens) {
      const row = byToken.get(token);
      if (!row) continue;
      const binding = next.get(row.accountId) ?? {
        userId: row.userId,
        tokens: [],
      };
      binding.tokens.push(token);
      next.set(row.accountId, binding);
    }
    const known = new Map(old.map((row) => [row.accountId, row]));
    const added = [...next].filter(([id]) => !known.has(id));
    for (const userId of [
      ...new Set(added.map(([, binding]) => binding.userId)),
    ].sort())
      await lockMentionRecipient(tx, userId);

    for (const row of old) {
      const binding = next.get(row.accountId);
      if (!binding)
        await tx.execute(
          sql`DELETE FROM content_mentions WHERE id = ${row.id}`,
        );
      else if (JSON.stringify(row.tokens) !== JSON.stringify(binding.tokens))
        await tx.execute(
          sql`UPDATE content_mentions SET tokens = ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(binding.tokens)}::jsonb)) WHERE id = ${row.id}`,
        );
    }
    for (const [accountId, { userId, tokens: bound }] of added) {
      const [row] = await tx.execute<{ id: string }>(sql`
        INSERT INTO content_mentions (${column}, account_id, user_id, tokens)
        SELECT ${itemId}, ${accountId}, ${userId},
          ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(bound)}::jsonb))
        WHERE NOT EXISTS (SELECT 1 FROM erased_mention_recipients WHERE user_id = ${userId})
        RETURNING id
      `);
      if (row)
        await enqueue(
          tx,
          activityEvent(randomUUID(), contentActivitySubjects.mention, {
            id: row.id,
          }),
        );
    }
  }

  async read(db: DbSession, kind: Kind, ids: string[], viewerId: string) {
    const result = new Map<string, Mention[]>();
    if (!ids.length) return result;
    const source =
      kind === 'post'
        ? sql`JOIN posts p ON p.id = m.post_id`
        : sql`JOIN comments c ON c.id = m.comment_id`;
    const item = kind === 'post' ? sql`p.id` : sql`c.id`;
    const author =
      kind === 'post'
        ? sql`CASE WHEN p.anonymous THEN a.user_id
          WHEN p.author_account_id IS NOT NULL THEN p.actor_user_id ELSE p.author_id END`
        : sql`CASE WHEN c.anonymous THEN a.user_id ELSE c.author_id END`;
    const rows = await db.execute<{
      itemId: string;
      actorId: string;
      accountId: string;
      tokens: string[];
    }>(sql`
      SELECT ${item} AS "itemId", ${author} AS "actorId", m.account_id AS "accountId", m.tokens
      FROM content_mentions m ${source}
      LEFT JOIN anonymous_authorship a ON a.content_type = ${kind} AND a.content_id = ${item}
      WHERE ${item} IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)
        AND ${author} IS NOT NULL
      ORDER BY m.id
    `);
    for (
      let offset = 0;
      offset < rows.length;
      offset += mentionLookupBatchSize
    ) {
      const entries = rows
        .slice(offset, offset + mentionLookupBatchSize)
        .map((row, key) => ({
          key: offset + key,
          actorId: row.actorId,
          target: { accountId: row.accountId },
        }));
      for (const { key, id, handle, displayName } of await this.#lookup({
        entries,
        viewerId,
      })) {
        const row = rows[key];
        if (!row) continue;
        const items = result.get(row.itemId) ?? [];
        items.push({ id, handle, displayName, tokens: row.tokens });
        result.set(row.itemId, items);
      }
    }
    return result;
  }
}
