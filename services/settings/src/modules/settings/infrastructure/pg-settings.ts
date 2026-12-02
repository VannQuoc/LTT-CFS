import { randomUUID } from 'node:crypto';
import {
  scannerThresholds,
  settingsChanged,
  settingsRegistry,
  settingsUpdate,
} from '@ltt/contracts';
import type { SettingsWireUpdate } from '@ltt/contracts';
import { enqueue, sql } from '@ltt/db-kit';
import type { DbSession, ServiceDatabase } from '@ltt/db-kit';
import { captureTrace, settingsKvKey } from '@ltt/service-kit';
import { SettingsFailure } from '../domain/state.js';
import type { Override, Value } from '../domain/state.js';
import type { Address, SettingsStore } from '../application/ports.js';

const tables = { config: sql`config_values`, feature: sql`feature_values` };
export const buckets = { config: 'cfg', feature: 'feat' } as const;
type Row = { version: number; value: Value; locked: boolean; deleted: boolean };
const thresholdKeys = Object.keys(
  scannerThresholds.shape,
) as (keyof typeof scannerThresholds.shape)[];
const thresholdDefaults = Object.fromEntries(
  thresholdKeys.map((key) => [key, settingsRegistry[key].default]),
);
const scannerThresholdLock = 'media.scanner.thresholds';

async function verifyScannerThresholds(
  tx: DbSession,
  address: Address,
  next: Override,
) {
  const schools = new Map<string, Record<string, Value>>();
  const platform: Record<string, Value> = {};
  const rows = await tx.execute<
    Pick<Row, 'value'> & { key: string; scopeId: string }
  >(sql`
    SELECT key, scope_id AS "scopeId", value FROM config_values
    WHERE key IN (${sql.join(
      thresholdKeys.map((key) => sql`${key}`),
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
  if ('deleted' in next) delete target[address.key];
  else target[address.key] = next.value;

  const effective = { ...thresholdDefaults, ...platform };
  const affected = address.scopeId
    ? schools.values()
    : [platform, ...schools.values()];
  for (const values of affected) {
    if (!scannerThresholds.safeParse({ ...effective, ...values }).success)
      throw new SettingsFailure(400, 'invalid_value');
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

  change(
    ...[address, expected, audit, decide]: Parameters<SettingsStore['change']>
  ) {
    const table = tables[address.layer];
    const lockedColumn =
      address.layer === 'feature' ? sql`locked` : sql`false AS locked`;
    const scannerKey =
      address.layer === 'config' &&
      thresholdKeys.some((key) => key === address.key);
    return this.#database.transaction(async (tx) => {
      // Both scanner keys share a lock across scopes so concurrent edits cannot invalidate the pair.
      const lockKey = scannerKey ? scannerThresholdLock : address.key;
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`,
      );
      const [current] = await tx.execute<Row>(sql`
        SELECT version, value, deleted, ${lockedColumn} FROM ${table} WHERE ${predicate(address)}
      `);
      if ((current?.version ?? 0) !== expected)
        throw new SettingsFailure(412, 'version_mismatch');

      const next = await decide(async (version) => {
        const [row] = await tx.execute<Row>(sql`
          SELECT version, deleted, new_value AS value, new_locked AS locked FROM settings_history
          WHERE layer = ${address.layer} AND ${predicate(address)} AND version = ${version}
        `);
        return row && override(row);
      });
      if (scannerKey) await verifyScannerThresholds(tx, address, next);
      if (address.scope !== 'platform' && address.layer === 'feature') {
        // Until Community provides a trusted group-to-school mapping, a group cannot
        // override a feature locked for a school.
        const parentScope =
          address.scope === 'school'
            ? sql`scope_type = 'platform'`
            : sql`scope_type IN ('platform', 'school')`;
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
    });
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
