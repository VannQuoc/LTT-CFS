import {
  adminSettingMetadata,
  configSections,
  featureSections,
} from '@ltt/contracts';
import type { SettingDefinition } from '@ltt/contracts';

// Bản giả lập API settings cho chế độ dữ liệu thử (NEXT_PUBLIC_LTT_FIXTURES=1).
// Dùng đúng registry thật trong @ltt/contracts nên mọi khoá, nhãn, khoảng hợp lệ
// khớp với server; chỉ phần lưu trữ là localStorage.

type Row = {
  value?: unknown;
  locked: boolean;
  version: number;
  deleted: boolean;
};
type Store = Record<string, Record<string, Row>>;
type History = {
  scope: string;
  layer: 'config' | 'feature';
  key: string;
  version: number;
  oldValue: unknown;
  override: { deleted: true } | { value: unknown; locked: boolean };
  oldLocked: boolean;
  actorId: string;
  reason: string | null;
  requestId: string;
  changedAt: string;
};

const storeKey = 'ltt-demo-settings';
const historyKey = 'ltt-demo-settings-history';
const entries = [...configSections, ...featureSections].flatMap((section) =>
  Object.entries<SettingDefinition>(section.entries).map(([key, setting]) => ({
    key,
    section: section.id,
    sectionLabel: section.label,
    layer: section.kind,
    setting,
  })),
);
const byKey = new Map(entries.map((entry) => [entry.key, entry]));
const metadataCache = new Map<
  string,
  ReturnType<typeof adminSettingMetadata>
>();
const metadata = (section: string, key: string, setting: SettingDefinition) => {
  let value = metadataCache.get(key);
  if (!value) {
    value = adminSettingMetadata(section, key, setting);
    metadataCache.set(key, value);
  }
  return value;
};

const load = <T>(key: string, fallback: T): T =>
  JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
const store = () => load<Store>(storeKey, {});
const history = () => load<History[]>(historyKey, []);
const failure = (status: number, code: string) =>
  Response.json({ code }, { status });

type Kind = 'platform' | 'school' | 'group';

function registry(scope: string, kind: Kind) {
  const rows = store();
  return entries
    .filter(({ setting }) => setting.scopes.includes(kind))
    .map(({ setting, ...entry }) => {
      const own = rows[scope]?.[entry.key];
      // Dữ liệu thử chỉ có một trường nên cấp nhóm kế thừa trường đầu tiên.
      const parents = (
        kind === 'school'
          ? [rows.platform]
          : kind === 'group'
            ? [
                rows.platform,
                ...Object.entries(rows)
                  .filter(([name]) => name.startsWith('school:'))
                  .map(([, value]) => value),
              ]
            : []
      ).map((level) => level?.[entry.key]);
      const parentLock = parents.find(
        (row) => row && !row.deleted && row.locked,
      );
      const parent = parents.findLast((row) => row && !row.deleted);
      const ownLive = own && !own.deleted ? own : undefined;
      const winner =
        parentLock ??
        ownLive ??
        (parent && !parent.deleted ? parent : undefined);
      const forced = setting.forcedValues?.dev;
      return {
        ...entry,
        label: setting.label,
        description: setting.description,
        apply: setting.apply,
        risk: setting.risk,
        recommended: setting.recommended,
        offWarning: setting.offWarning,
        // Nhóm lớn, nhóm con, schema, đơn vị: dùng đúng hàm server dùng (T16a).
        ...metadata(entry.section, entry.key, setting),
        default: setting.default,
        scopes: setting.scopes,
        readers: setting.readers,
        lockable: setting.lockable === true,
        canEdit: !parentLock && forced === undefined,
        missingRequirements: [...(setting.requires ?? [])],
        version: own?.version ?? 0,
        override: ownLive
          ? { value: ownLive.value, locked: ownLive.locked }
          : { deleted: true },
        effective: forced ?? (winner ? winner.value : setting.default),
        source:
          forced !== undefined
            ? 'environment'
            : winner === ownLive && ownLive
              ? kind
              : winner
                ? winner === rows.platform?.[entry.key]
                  ? 'platform'
                  : 'school'
                : 'default',
        lockedBy: parentLock
          ? parentLock === rows.platform?.[entry.key]
            ? 'platform'
            : 'school'
          : null,
      };
    });
}

type Mutation =
  | {
      action: 'set';
      value: unknown;
      locked?: boolean;
      reason?: string;
      confirmed?: boolean;
    }
  | { action: 'delete'; reason?: string; confirmed?: boolean }
  | {
      action: 'rollback';
      version: number;
      reason?: string;
      confirmed?: boolean;
    };

function write(
  scope: string,
  key: string,
  version: number,
  mutation: Mutation,
  actorId: string,
  rows: Store,
  log: History[],
) {
  const entry = byKey.get(key);
  if (!entry) return failure(404, 'unknown_setting');
  const current = rows[scope]?.[key];
  if ((current?.version ?? 0) !== version) return failure(409, 'p1.conflict');
  if (
    entry.setting.risk === 'high' &&
    (!mutation.reason || mutation.confirmed !== true)
  )
    return failure(400, 'confirmation_required');
  let next: Row;
  const finish = () => {
    rows[scope] = { ...rows[scope], [key]: next };
    const effectiveBefore =
      current && !current.deleted ? current.value : entry.setting.default;
    log.unshift({
      scope,
      layer: entry.layer,
      key,
      version: next.version,
      oldValue: effectiveBefore,
      oldLocked: current?.locked ?? false,
      override: next.deleted
        ? { deleted: true }
        : { value: next.value, locked: next.locked },
      actorId,
      reason: mutation.reason ?? null,
      requestId: crypto.randomUUID(),
      changedAt: new Date().toISOString(),
    });
    return { key, version: next.version, override: log[0]!.override };
  };
  if (mutation.action === 'delete') {
    next = { locked: false, version: version + 1, deleted: true };
  } else {
    let value: unknown;
    let locked: boolean;
    if (mutation.action === 'rollback') {
      const old = log.find(
        (row) =>
          row.scope === scope &&
          row.key === key &&
          row.version === mutation.version,
      );
      if (!old) return failure(404, 'version_not_found');
      if (!('value' in old.override)) {
        next = { locked: false, version: version + 1, deleted: true };
        return finish();
      }
      value = old.override.value;
      locked = old.override.locked;
    } else {
      value = mutation.value;
      locked = mutation.locked ?? false;
    }
    if (!entry.setting.schema.safeParse(value).success)
      return failure(400, 'invalid_value');
    next = { value, locked, version: version + 1, deleted: false };
  }
  return finish();
}

function persist(rows: Store, log: History[]) {
  localStorage.setItem(storeKey, JSON.stringify(rows));
  localStorage.setItem(historyKey, JSON.stringify(log.slice(0, 500)));
}

function status() {
  const rows = store();
  const applied = Object.fromEntries(
    Object.entries(rows.platform ?? {}).map(([key, row]) => [key, row.version]),
  );
  const services = [
    'gateway',
    'identity',
    'community',
    'content',
    'media',
    'moderation',
    'notification',
    'campus',
    'settings',
  ];
  return {
    environment: 'dev' as const,
    instances: services.map((service) => ({
      service,
      instance: service + '-1',
      version: '0.3.0',
      applied,
      providers:
        service === 'notification'
          ? { email: true, push: false }
          : service === 'media'
            ? { r2: true }
            : service === 'identity'
              ? { email: true, turnstile: false }
              : {},
    })),
  };
}

const previews = new Map<
  string,
  {
    scope: string;
    overrides: Record<string, { value: unknown; locked: boolean }>;
  }
>();

export function fakeSettings(
  path: string,
  method: string,
  query: URLSearchParams,
  body: Record<string, unknown>,
  actorId: string,
  allowed: (kind: Kind, id?: string) => boolean,
) {
  if (!path.startsWith('/api/admin/settings/')) return undefined;
  if (path === '/api/admin/settings/status')
    return allowed('platform')
      ? Response.json(status())
      : failure(403, 'p1.forbidden');
  const match =
    /^\/api\/admin\/settings\/(platform|(school|group)\/([^/]+))(\/.*)?$/u.exec(
      path,
    );
  if (!match) return failure(404, 'not_found');
  const kind: Kind = match[1] === 'platform' ? 'platform' : (match[2] as Kind);
  if (!allowed(kind, match[3])) return failure(403, 'p1.forbidden');
  const scope = kind === 'platform' ? 'platform' : kind + ':' + match[3];
  const rest = (match[4] ?? '').replace(/^\/registry$/u, '');

  if (rest === '' && method === 'GET')
    return Response.json({ items: registry(scope, kind) });
  if (rest === '/history') {
    const key = query.get('key');
    const section = query.get('section');
    const items = history().filter(
      (row) =>
        row.scope === scope &&
        (!key || row.key === key) &&
        (!section || row.key.startsWith(section + '.')),
    );
    const start = Number(query.get('cursor') ?? 0);
    const page = items.slice(start, start + 30).map((row) => {
      const copy: Partial<History> = { ...row };
      delete copy.scope;
      return copy;
    });
    return Response.json({
      items: page,
      nextCursor: start + 30 < items.length ? String(start + 30) : null,
    });
  }
  if (rest === '/export' && kind === 'platform') {
    const overrides = Object.fromEntries(
      Object.entries(store().platform ?? {})
        .filter(([, row]) => !row.deleted)
        .map(([key, row]) => [key, { value: row.value, locked: row.locked }]),
    );
    // JSON hợp lệ cũng là YAML 1.2, đủ cho dữ liệu thử.
    return Response.json({
      yaml: JSON.stringify({ format: 1, overrides }, null, 2) + '\n',
    });
  }
  if (rest === '/import' && method === 'POST') {
    let parsed: {
      format?: number;
      overrides?: Record<string, { value: unknown; locked: boolean }>;
    };
    try {
      parsed = JSON.parse(String(body.yaml));
    } catch {
      return failure(400, 'invalid_import_yaml');
    }
    if (parsed.format !== 1 || !parsed.overrides)
      return failure(400, 'invalid_import_yaml');
    const rows = store()[scope] ?? {};
    const diff = [];
    for (const [key, after] of Object.entries(parsed.overrides)) {
      if (!byKey.has(key)) return failure(404, 'unknown_setting');
      const row = rows[key];
      diff.push({
        key,
        version: row?.version ?? 0,
        before:
          row && !row.deleted
            ? { value: row.value, locked: row.locked }
            : { deleted: true },
        after,
      });
    }
    const jobId = crypto.randomUUID();
    previews.set(jobId, { scope, overrides: parsed.overrides });
    return Response.json({ jobId, fileHash: '0'.repeat(64), diff });
  }
  const confirm = /^\/import\/([^/]+)\/confirm$/u.exec(rest);
  if (confirm && method === 'POST') {
    const preview = previews.get(confirm[1]!);
    if (!preview || preview.scope !== scope)
      return failure(404, 'import_not_found');
    const rows = store();
    const log = history();
    const items = [];
    for (const [key, after] of Object.entries(preview.overrides)) {
      const result = write(
        scope,
        key,
        rows[scope]?.[key]?.version ?? 0,
        {
          action: 'set',
          ...after,
          reason: String(body.reason ?? 'Nhập tệp'),
          confirmed: true,
        },
        actorId,
        rows,
        log,
      );
      if (result instanceof Response) return result;
      items.push(result);
    }
    previews.delete(confirm[1]!);
    persist(rows, log);
    return Response.json({ items });
  }
  if (rest === '/values' && method === 'POST' && kind === 'platform') {
    const rows = store();
    const log = history();
    const items = [];
    for (const change of body.changes as {
      key: string;
      version: number;
      mutation: Mutation;
    }[]) {
      const result = write(
        scope,
        change.key,
        change.version,
        change.mutation,
        actorId,
        rows,
        log,
      );
      if (result instanceof Response) return result;
      items.push(result);
    }
    persist(rows, log);
    return Response.json({ items });
  }
  const value = /^\/values\/([^/]+)$/u.exec(rest);
  if (value && method === 'PUT') {
    const rows = store();
    const log = history();
    const key = decodeURIComponent(value[1]!);
    const result = write(
      scope,
      key,
      body.version as number,
      body.mutation as Mutation,
      actorId,
      rows,
      log,
    );
    if (result instanceof Response) return result;
    persist(rows, log);
    return Response.json({
      version: result.version,
      override: result.override,
    });
  }
  return failure(404, 'not_found');
}
