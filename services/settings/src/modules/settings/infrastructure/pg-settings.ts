import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  configConstraints,
  isSettingKey,
  settingsChanged,
  settingsImportDiff,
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

type Change = Parameters<SettingsStore['change']>;
type ImportTarget = Pick<Address, 'scope' | 'scopeId'>;
type ImportCandidate = {
  address: Address;
  next: Extract<Override, { value: Value }>;
  validate(): void;
};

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
  changes: readonly { address: Address; next: Override }[],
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
  for (const { address: changed, next } of changes) {
    if (!constraint.keys.some((key) => key === changed.key)) continue;
    const target = changed.scopeId ? school(changed.scopeId) : platform;
    if ('deleted' in next) delete target[changed.key];
    else target[changed.key] = next.value;
  }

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

async function currentRow(tx: DbSession, address: Address) {
  const locked =
    address.layer === 'feature' ? sql`locked` : sql`false AS locked`;
  const [row] = await tx.execute<Row>(sql`
    SELECT version, value, deleted, ${locked} FROM ${tables[address.layer]}
    WHERE ${predicate(address)}
  `);
  return row;
}

async function verifyParentLock(
  tx: DbSession,
  address: Address,
  next: Override,
) {
  if (
    address.scope === 'platform' ||
    address.layer !== 'feature' ||
    'deleted' in next
  )
    return;
  const parentScope =
    address.scope === 'group' && address.schoolId
      ? sql`(scope_type = 'platform' OR (scope_type = 'school' AND scope_id = ${address.schoolId}))`
      : sql`scope_type = 'platform'`;
  const locked = await tx.execute(sql`
    SELECT 1 FROM feature_values WHERE key = ${address.key} AND ${parentScope}
      AND locked AND NOT deleted LIMIT 1
  `);
  if (locked.length) throw new SettingsFailure(409, 'parent_locked');
}

async function verifyConstraints(
  tx: DbSession,
  addresses: readonly Address[],
  changes: readonly { address: Address; next: Override }[] = [],
) {
  const checked = new Set<string>();
  for (const address of addresses) {
    for (const constraint of constraintsFor(address)) {
      const check = `${constraint.id}:${address.scopeId ?? ''}`;
      if (checked.has(check)) continue;
      checked.add(check);
      await verifyConstraint(tx, address, changes, constraint);
    }
  }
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

  async operationalNumber(
    key:
      | 'ops.serviceHttp.timeoutMs'
      | 'ops.settings.reconcileMs'
      | 'ops.settings.reconcileBatchSize',
  ) {
    const [row] = await this.#database.execute<{ value: Value }>(sql`
      SELECT value FROM config_values WHERE key = ${key} AND scope_type = 'platform'
        AND scope_id = '' AND NOT deleted
    `);
    const definition = settingsRegistry[key];
    return definition.schema.parse(row?.value ?? definition.default);
  }

  change(...args: Parameters<SettingsStore['change']>) {
    return this.#database.transaction(async (tx) => {
      await lockSettings(tx, [args[0]]);
      return this.#change(tx, args, true);
    });
  }

  batch(changes: readonly Change[]) {
    return this.#database.transaction((tx) => this.#applyBatch(tx, changes));
  }

  previewImport(
    target: ImportTarget,
    actor: string,
    fileHash: string,
    candidates: readonly ImportCandidate[],
  ) {
    return this.#database.transaction(async (tx) => {
      await lockSettings(
        tx,
        candidates.map(({ address }) => address),
      );
      const entries = [];
      const changes = [];
      for (const candidate of candidates) {
        const { address, next } = candidate;
        const current = await currentRow(tx, address);
        const before = current ? override(current) : { deleted: true as const };
        if (isDeepStrictEqual(before, next)) continue;
        if (current?.version === 2147483647)
          throw new SettingsFailure(409, 'version_exhausted');
        candidate.validate();
        await verifyParentLock(tx, address, next);
        changes.push(candidate);
        entries.push({
          key: address.key,
          version: current?.version ?? 0,
          before,
          after: next,
        });
      }
      await verifyConstraints(
        tx,
        candidates.map(({ address }) => address),
        changes,
      );
      const diff = settingsImportDiff.parse(entries);
      const jobId = randomUUID();
      await tx.execute(sql`
        INSERT INTO import_jobs (id, file_hash, diff, status, actor_id, scope_type, scope_id)
        VALUES (${jobId}, ${fileHash}, ${JSON.stringify(diff)}::jsonb, 'pending',
          ${actor}, ${target.scope}, ${target.scopeId ?? null})
      `);
      return { jobId, fileHash, diff };
    });
  }

  confirmImport(
    target: ImportTarget,
    actor: string,
    jobId: string,
    prepare: (
      diff: ReturnType<typeof settingsImportDiff.parse>,
    ) => readonly Change[],
  ) {
    return this.#database.transaction(async (tx) => {
      const [job] = await tx.execute<{ diff: unknown; status: string }>(sql`
        SELECT diff, status FROM import_jobs
        WHERE id = ${jobId} AND actor_id = ${actor} AND scope_type = ${target.scope}
          AND scope_id IS NOT DISTINCT FROM ${target.scopeId ?? null}::uuid
        FOR UPDATE
      `);
      if (!job) throw new SettingsFailure(404, 'import_not_found');
      if (job.status !== 'pending')
        throw new SettingsFailure(409, 'import_applied');
      const diff = settingsImportDiff.parse(job.diff);
      const results = await this.#applyBatch(tx, prepare(diff), true);
      await tx.execute(sql`
        UPDATE import_jobs SET status = 'applied', applied_at = now() WHERE id = ${jobId}
      `);
      return {
        items: results.map((result, index) => ({
          ...result,
          key: diff[index]?.key,
        })),
      };
    });
  }

  async #applyBatch(
    tx: DbSession,
    changes: readonly Change[],
    importing = false,
  ) {
    const addresses = changes.map(([address]) => address);
    await lockSettings(tx, addresses);
    const results = [];
    for (const change of changes)
      results.push(await this.#change(tx, change, false));
    try {
      await verifyConstraints(tx, addresses);
    } catch (error) {
      if (
        importing &&
        error instanceof SettingsFailure &&
        error.code === 'invalid_value'
      )
        throw new SettingsFailure(409, 'import_constraint_changed');
      throw error;
    }
    return results;
  }

  async #change(
    tx: DbSession,
    [address, expected, audit, decide]: Parameters<SettingsStore['change']>,
    check: boolean,
  ) {
    const table = tables[address.layer];
    const current = await currentRow(tx, address);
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
    if (check) await verifyConstraints(tx, [address], [{ address, next }]);
    await verifyParentLock(tx, address, next);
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
      key?: string | undefined;
      section?: string | undefined;
      actorId?: string | undefined;
      from?: string | undefined;
      to?: string | undefined;
    },
    limit: number,
  ) {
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
