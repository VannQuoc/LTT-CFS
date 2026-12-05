import { randomUUID } from 'node:crypto';
import {
  configConstraints,
  isSettingKey,
  settingsChanged,
  settingsRegistry,
  settingsUpdate,
} from '@ltt/contracts';
import type { SettingsWireUpdate } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { captureTrace, settingsKvKey } from '@ltt/service-kit';
import { SettingsFailure, SettingsVersionConflict } from '../domain/state.js';
import type { Override, Value } from '../domain/state.js';
import type { Address, SettingsStore } from '../application/ports.js';

const tables = { config: sql`config_values`, feature: sql`feature_values` };
export const buckets = { config: 'cfg', feature: 'feat' } as const;
type Row = { version: number; value: Value; locked: boolean; deleted: boolean };
const constraints = configConstraints.map(({ id, schema }) => {
  const keys = Object.keys(schema.shape).filter(isSettingKey);
  return {
    id,
    schema,
    keys,
    defaults: Object.fromEntries(
      keys.map((key) => [key, settingsRegistry[key].default]),
    ),
  };
});

async function verifyConstraint(
  tx: DbSession,
  address: Address,
  next: Override | undefined,
  constraint: (typeof constraints)[number],
) {
  const schools = new Map<string, Record<string, Value>>();
  const platform: Record<string, Value> = {};
  const rows = await tx.execute<
    Pick<Row, 'value'> & { key: string; scopeId: string }
  >(sql`
    SELECT key, scope_id AS "scopeId", value FROM config_values
    WHERE key IN (${sql.join(
      constraint.keys.map((key) => sql`${key}`),
      sql`, `,
    )})
      AND NOT deleted
      ${address.scope === 'school' ? sql`AND scope_id IN ('', ${address.scopeId})` : sql``}
  `);
  const school = (id: string) => {
    const values = schools.get(id) ?? {};
    schools.set(id, values);
    return values;
  };
  for (const row of rows) {
    const values = row.scopeId ? school(row.scopeId) : platform;
    values[row.key] = row.value;
  }
  const target = address.scopeId ? school(address.scopeId) : platform;
  if (next && 'deleted' in next) delete target[address.key];
  else if (next) target[address.key] = next.value;

  const effective = { ...constraint.defaults, ...platform };
  const affected = address.scopeId
    ? schools.values()
    : [platform, ...schools.values()];
  for (const values of affected) {
    if (!constraint.schema.safeParse({ ...effective, ...values }).success)
      throw new SettingsFailure(400, 'invalid_value');
  }
}

function constraintsFor(address: Address) {
  return address.layer === 'config'
    ? constraints.filter(({ keys }) => keys.some((key) => key === address.key))
    : [];
}

async function lockSettings(tx: DbSession, addresses: readonly Address[]) {
  const locks = new Set(
    addresses.flatMap((address) => {
      const applicable = constraintsFor(address);
      return applicable.length ? applicable.map(({ id }) => id) : [address.key];
    }),
  );
  for (const lock of [...locks].sort()) {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
    );
  }
}

function predicate(address: Address) {
  return sql`key = ${address.key} AND scope_type = ${address.scope} AND scope_id = ${address.scopeId ?? ''}`;
}

function override(row: Row): Override {
  return row.deleted
    ? { deleted: true }
    : { value: row.value, locked: row.locked };
}

function update(
  address: Address,
  version: number,
  change: Override,
): SettingsWireUpdate {
  return settingsUpdate.parse({
    scope: address.scope,
    scopeId: address.scopeId,
    key: address.key,
    version,
    ...change,
  });
}

export class PgSettingsStore implements SettingsStore {
  readonly #database: ServiceDatabase;

  constructor(database: ServiceDatabase) {
    this.#database = database;
  }

  change(...args: Parameters<SettingsStore['change']>) {
    return this.#database.transaction(async (tx) => {
      await lockSettings(tx, [args[0]]);
      return this.#change(tx, args, true);
    });
  }

  async batch(changes: readonly Parameters<SettingsStore['change']>[]) {
    return this.#database.transaction(async (tx) => {
      const addresses = changes.map(([address]) => address);
      await lockSettings(tx, addresses);
      const results = [];
      for (const change of changes)
        results.push(await this.#change(tx, change, false));
      const checked = new Set<string>();
      for (const address of addresses) {
        for (const constraint of constraintsFor(address)) {
          const check = `${constraint.id}:${address.scopeId ?? ''}`;
          if (checked.has(check)) continue;
          checked.add(check);
          await verifyConstraint(tx, address, undefined, constraint);
        }
      }
      return results;
    });
  }

  async #change(
    tx: DbSession,
    [address, expected, audit, decide]: Parameters<SettingsStore['change']>,
    check: boolean,
  ) {
    const table = tables[address.layer];
    const lockedColumn =
      address.layer === 'feature' ? sql`locked` : sql`false AS locked`;
    const [current] = await tx.execute<Row>(sql`
        SELECT version, value, deleted, ${lockedColumn} FROM ${table} WHERE ${predicate(address)}
      `);
    if ((current?.version ?? 0) !== expected)
      throw new SettingsVersionConflict({
        key: address.key,
        version: current?.version ?? 0,
        override: current ? override(current) : { deleted: true },
      });

    const next = await decide(async (version) => {
      const [row] = await tx.execute<Row>(sql`
          SELECT version, deleted, new_value AS value, new_locked AS locked FROM settings_history
          WHERE layer = ${address.layer} AND ${predicate(address)} AND version = ${version}
        `);
      return row && override(row);
    });
    if (check) {
      for (const constraint of constraintsFor(address))
        await verifyConstraint(tx, address, next, constraint);
    }
    if (address.scope !== 'platform' && address.layer === 'feature') {
      const parentScope =
        address.scope === 'group' && address.schoolId
          ? sql`(scope_type = 'platform' OR (scope_type = 'school' AND scope_id = ${address.schoolId}))`
          : sql`scope_type = 'platform'`;
      const locked = await tx.execute(sql`
          SELECT 1 FROM feature_values WHERE key = ${address.key} AND ${parentScope}
            AND locked AND NOT deleted LIMIT 1
        `);
      if (locked.length && !('deleted' in next))
        throw new SettingsFailure(409, 'parent_locked');
    }
    const version = expected + 1;
    const deleted = 'deleted' in next;
    const value = deleted ? null : JSON.stringify(next.value);
    const locked = !deleted && next.locked;
    const feature = address.layer === 'feature';
    await tx.execute(sql`
        INSERT INTO ${table} (key, scope_type, scope_id, version, value, deleted, updated_by${feature ? sql`, locked` : sql``})
        VALUES (${address.key}, ${address.scope}, ${address.scopeId ?? ''}, ${version}, ${value}::jsonb,
          ${deleted}, ${audit.actorId}${feature ? sql`, ${locked}` : sql``})
        ON CONFLICT (key, scope_type, scope_id) DO UPDATE
        SET version = excluded.version, value = excluded.value, deleted = excluded.deleted,
          updated_by = excluded.updated_by, updated_at = now()${feature ? sql`, locked = excluded.locked` : sql``}
      `);
    await tx.execute(sql`
        INSERT INTO settings_history (layer, key, scope_type, scope_id, version, old_value, new_value,
          old_locked, new_locked, deleted, actor_id, reason, request_id)
        VALUES (${address.layer}, ${address.key}, ${address.scope}, ${address.scopeId ?? ''}, ${version},
          ${current && !current.deleted ? JSON.stringify(current.value) : null}::jsonb, ${value}::jsonb,
          ${current?.locked ?? false}, ${locked}, ${deleted}, ${audit.actorId}, ${audit.reason ?? null}, ${audit.requestId})
      `);
    const row = update(address, version, next);
    await enqueue(tx, {
      subject: settingsChanged,
      envelope: {
        event_id: randomUUID(),
        entity_id: settingsKvKey(address),
        version,
        payload: { bucket: buckets[address.layer], row },
      },
      trace: captureTrace(audit.requestId),
    });
    return { version, override: next };
  }

  async snapshot(scope: Address['scope'], scopeId?: string, schoolId?: string) {
    return this.#database.execute<
      Row & { key: string; scope: Address['scope'] }
    >(sql`
      SELECT key, scope_type AS scope, value, locked, deleted, version FROM feature_values
      WHERE scope_type = 'platform' OR (scope_type = 'school' AND scope_id = ${schoolId ?? ''})
        OR (scope_type = ${scope} AND scope_id = ${scopeId ?? ''})
      UNION ALL
      SELECT key, scope_type AS scope, value, false, deleted, version FROM config_values
      WHERE scope_type = 'platform' OR (scope_type = 'school' AND scope_id = ${schoolId ?? ''})
    `);
  }

  async historyPage(
    scope: Address['scope'],
    scopeId: string | undefined,
    query: {
      cursor?: string | undefined;
      limit?: string | undefined;
      key?: string | undefined;
      section?: string | undefined;
      actorId?: string | undefined;
      from?: string | undefined;
      to?: string | undefined;
    },
  ) {
    const limit = Number(query.limit ?? 25);
    const rows = await this.#database.execute<
      Row & {
        id: string;
        layer: Address['layer'];
        key: string;
        oldValue: Value;
        oldLocked: boolean;
        actorId: string;
        requestId: string;
        reason: string | null;
        changedAt: string | Date;
      }
    >(sql`
      SELECT id::text, layer, key, version, old_value AS "oldValue", new_value AS value,
        old_locked AS "oldLocked", new_locked AS locked, deleted, actor_id AS "actorId",
        request_id AS "requestId", reason, created_at AS "changedAt"
      FROM settings_history
      WHERE scope_type = ${scope} AND scope_id = ${scopeId ?? ''}
      ${query.cursor ? sql`AND id < ${query.cursor}::bigint` : sql``}
      ${query.key ? sql`AND key = ${query.key}` : sql``}
      ${query.section ? sql`AND split_part(key, '.', 1) = ${query.section}` : sql``}
      ${query.actorId ? sql`AND actor_id = ${query.actorId}` : sql``}
      ${query.from ? sql`AND created_at >= ${query.from}::timestamptz` : sql``}
      ${query.to ? sql`AND created_at <= ${query.to}::timestamptz` : sql``}
      ORDER BY id DESC LIMIT ${limit + 1}
    `);
    return {
      items: rows.slice(0, limit).map((row) => ({
        layer: row.layer,
        key: row.key,
        version: row.version,
        oldValue: row.oldValue,
        oldLocked: row.oldLocked,
        actorId: row.actorId,
        requestId: row.requestId,
        reason: row.reason,
        override: override(row),
        changedAt: new Date(row.changedAt).toISOString(),
      })),
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }

  async history(address: Address, before: number, limit: number) {
    const rows = await this.#database.execute<
      Row & { changedAt: string; actorId: string; reason: string | null }
    >(sql`
      SELECT version, deleted, new_value AS value, new_locked AS locked,
        created_at AS "changedAt", actor_id AS "actorId", reason
      FROM settings_history WHERE layer = ${address.layer} AND ${predicate(address)}
        AND version < ${before}::bigint ORDER BY version DESC LIMIT ${limit}
    `);
    return rows.map(({ version, changedAt, actorId, reason, ...row }) => ({
      version,
      changedAt: new Date(changedAt),
      actorId,
      reason,
      override: override({ ...row, version }),
    }));
  }
}

export async function markSynced(
  session: DbSession,
  layer: Address['layer'],
  row: SettingsWireUpdate,
) {
  if (row.scope === 'user') throw new Error('Sai bucket cấu hình P0.');
  const address = { ...row, scope: row.scope, layer };
  await session.execute(sql`
    UPDATE ${tables[layer]} SET kv_synced_version = ${row.version}
    WHERE ${predicate(address)} AND version = ${row.version} AND kv_synced_version < ${row.version}
  `);
}

export async function* settingsRows(
  session: DbSession,
  layer: Address['layer'],
  batchSize: number,
) {
  const table = tables[layer];
  const lockedColumn = layer === 'feature' ? sql`locked` : sql`false AS locked`;
  let position = { key: '', scope: '', scopeId: '' };
  for (;;) {
    const rows = await session.execute<
      Row & { key: string; scope: Address['scope']; scopeId: string }
    >(sql`
      SELECT key, scope_type AS scope, scope_id AS "scopeId", version, value, deleted, ${lockedColumn}
      FROM ${table}
      WHERE (key, scope_type, scope_id) > (${position.key}, ${position.scope}, ${position.scopeId})
      ORDER BY key, scope_type, scope_id LIMIT ${batchSize}
    `);
    for (const row of rows) {
      position = row;
      yield update(
        { ...row, scopeId: row.scopeId || undefined, layer },
        row.version,
        override(row),
      );
    }
    if (rows.length < batchSize) break;
  }
}
