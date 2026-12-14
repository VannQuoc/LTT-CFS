import { isSettingKey, scopes, settingsRegistry } from '@ltt/contracts';
import type {
  AppEnvironment,
  GroupKind,
  SettingDefinition,
  SettingKey,
  SettingScope,
  SettingValue,
} from '@ltt/contracts';

type SettingAddress = { key: string; version: number } & (
  | { scope: 'platform'; scopeId?: undefined }
  | { scope: Exclude<SettingScope, 'platform'>; scopeId: string }
);
export type SettingsUpdate = SettingAddress &
  ({ value: unknown; locked?: boolean | undefined } | { deleted: true });
type Stored = {
  version: number;
  locked: boolean;
  deleted: boolean;
  value?: unknown;
};

export type SettingsEvent =
  | { type: 'update'; update: SettingsUpdate }
  | { type: 'offline' }
  | { type: 'snapshot'; updates: readonly SettingsUpdate[] };

export interface SettingsTransport {
  // Connect starts a gap-free snapshot/watch pair. Deliver updates after the initial snapshot's
  // cut, even if connect has not resolved. After an outage, replay using a snapshot event.
  // Absence does not erase cached rows: send versioned tombstones for deleted settings.
  connect(
    reader: string,
    receive: (event: SettingsEvent) => void,
    signal: AbortSignal,
  ): Promise<readonly SettingsUpdate[]>;
}

export type SettingsContext = {
  school?: string;
  group?: string;
  user?: string;
  groupKind?: GroupKind;
  availableRequirements?: ReadonlySet<string>;
};

type Options = {
  reader: string;
  appEnv: AppEnvironment;
  now?: () => number;
  warn?: (
    code: 'settings.invalid' | 'settings.stale' | 'settings.unavailable',
    key?: SettingKey,
  ) => void;
};

export function resolveSetting(
  definition: SettingDefinition,
  overrides: readonly (Stored | undefined)[],
  groupKind?: GroupKind,
  availableRequirements?: ReadonlySet<string>,
): unknown {
  if (
    definition.requires?.some(
      (requirement) => !availableRequirements?.has(requirement),
    )
  ) {
    return definition.failClosedValue ?? false;
  }
  // The array order is platform, school, group, user.
  const locked = overrides.find(
    (override) => override?.locked && !override.deleted,
  );
  const nearest =
    locked ?? overrides.findLast((override) => override && !override.deleted);
  if (nearest) return nearest.value;
  if (
    groupKind &&
    definition.groupDefaults &&
    Object.hasOwn(definition.groupDefaults, groupKind)
  ) {
    return definition.groupDefaults[groupKind];
  }
  return definition.default;
}

export class SettingsClient {
  private readonly transport: SettingsTransport;
  private readonly options: Options;
  private readonly values = new Map<string, Stored>();
  private readonly staleWarnings = new Set<SettingKey>();
  private readonly now: () => number;
  private controller: AbortController | undefined;
  private starting: Promise<void> | undefined;
  private disconnectedAt: number | undefined;
  private loaded = false;

  constructor(transport: SettingsTransport, options: Options) {
    this.transport = transport;
    this.options = options;
    this.now = options.now ?? (() => performance.now());
  }

  get ready() {
    return this.loaded;
  }
  explicitSchools(key: SettingKey) {
    if (
      !this.ready ||
      !settingsRegistry[key].readers.some(
        (reader) => reader === this.options.reader,
      )
    )
      return [];
    const schools: string[] = [];
    for (const [address, row] of this.values) {
      const [name, scope, id] = JSON.parse(address) as [string, string, string];
      if (name === key && scope === 'school' && !row.deleted) schools.push(id);
    }
    return schools.sort();
  }

  start(): Promise<void> {
    if (this.starting) return this.starting;
    const controller = new AbortController();
    this.controller = controller;
    this.starting = Promise.resolve().then(() => this.load(controller));
    return this.starting;
  }

  stop() {
    this.controller?.abort();
    this.controller = undefined;
    this.starting = undefined;
    this.loaded = false;
    this.values.clear();
    this.disconnectedAt = undefined;
    this.staleWarnings.clear();
  }

  get<K extends SettingKey>(
    key: K,
    context: SettingsContext = {},
  ): SettingValue<K> {
    const definition: SettingDefinition = settingsRegistry[key];
    const forced = definition.forcedValues?.[this.options.appEnv];
    if (forced !== undefined) return structuredClone(forced) as SettingValue<K>;
    if (!this.loaded) {
      return structuredClone(
        definition.failClosedValue ??
          resolveSetting(
            definition,
            [],
            context.groupKind,
            context.availableRequirements,
          ),
      ) as SettingValue<K>;
    }
    if (
      this.disconnectedAt !== undefined &&
      definition.maxStaleSeconds !== undefined &&
      this.now() - this.disconnectedAt >= definition.maxStaleSeconds * 1000
    ) {
      if (!this.staleWarnings.has(key)) {
        this.staleWarnings.add(key);
        this.options.warn?.('settings.stale', key);
      }
      if (definition.failClosedValue !== undefined)
        return structuredClone(definition.failClosedValue) as SettingValue<K>;
    }

    const overrides = scopes.map((scope) => {
      const scopeId = scope === 'platform' ? undefined : context[scope];
      if (scope !== 'platform' && !scopeId) return undefined;
      return this.values.get(JSON.stringify([key, scope, scopeId]));
    });
    const value = resolveSetting(
      definition,
      overrides,
      context.groupKind,
      context.availableRequirements,
    );
    return (
      typeof value === 'object' ? structuredClone(value) : value
    ) as SettingValue<K>;
  }

  private async load(controller: AbortController) {
    const pending: SettingsEvent[] = [];
    try {
      controller.signal.throwIfAborted();
      const initial = await this.transport.connect(
        this.options.reader,
        (event) => {
          if (controller.signal.aborted) return;
          if (this.loaded) this.receive(event);
          else pending.push(event);
        },
        controller.signal,
      );
      controller.signal.throwIfAborted();
      for (const update of initial) this.apply(update);
      for (const event of pending) this.receive(event);
      pending.length = 0;
      this.loaded = true;
    } catch {
      if (!controller.signal.aborted) {
        this.stop();
        this.options.warn?.('settings.unavailable');
      }
      throw new Error('Không tải được cấu hình ban đầu.');
    }
  }

  private receive(event: SettingsEvent) {
    switch (event.type) {
      case 'update':
        this.apply(event.update);
        break;
      case 'offline':
        if (this.disconnectedAt === undefined) {
          this.disconnectedAt = this.now();
          this.options.warn?.('settings.unavailable');
        }
        break;
      case 'snapshot':
        for (const update of event.updates) this.apply(update);
        this.disconnectedAt = undefined;
        this.staleWarnings.clear();
        break;
    }
  }

  private apply(update: SettingsUpdate) {
    const key = update.key;
    if (!isSettingKey(key)) return;
    const definition: SettingDefinition = settingsRegistry[key];
    if (!definition.readers.includes(this.options.reader)) return;
    if (
      !definition.scopes.includes(update.scope) ||
      (update.scope === 'platform'
        ? update.scopeId !== undefined
        : !update.scopeId) ||
      !Number.isSafeInteger(update.version) ||
      update.version < 1
    ) {
      this.options.warn?.('settings.invalid', key);
      return;
    }
    const address = JSON.stringify([key, update.scope, update.scopeId]);
    const previous = this.values.get(address);
    if (previous && update.version <= previous.version) return;
    if ('deleted' in update) {
      this.values.set(address, {
        version: update.version,
        deleted: true,
        locked: false,
      });
      return;
    }
    const result = definition.schema.safeParse(update.value);
    if (
      !result.success ||
      (update.locked && (!definition.lockable || update.scope === 'user'))
    ) {
      this.options.warn?.('settings.invalid', key);
      return;
    }
    this.values.set(address, {
      version: update.version,
      value: result.data,
      locked: update.locked ?? false,
      deleted: false,
    });
  }
}
