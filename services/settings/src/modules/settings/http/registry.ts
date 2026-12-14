import {
  adminSettingMetadata,
  configSections,
  featureSections,
  scopes,
} from '@ltt/contracts';
import type {
  AppEnvironment,
  GroupKind,
  SettingDefinition,
  SettingScope,
} from '@ltt/contracts';
import { resolveSetting } from '@ltt/service-kit';
import { z } from 'zod';
import { SettingsFailure } from '../domain/state.js';
import type { Value } from '../domain/state.js';
import type { Address, Definition } from '../application/ports.js';

const entries = [...configSections, ...featureSections].flatMap((section) =>
  Object.entries<SettingDefinition>(section.entries).map(([key, setting]) => ({
    section: section.id,
    sectionLabel: section.label,
    layer: section.kind,
    ...adminSettingMetadata(section.id, key, setting),
    key,
    setting,
  })),
);
const byKey = new Map(entries.map((entry) => [entry.key, entry]));
function validate(setting: SettingDefinition, value: unknown): Value {
  const parsed = setting.schema.safeParse(value);
  if (!parsed.success) throw new SettingsFailure(400, 'invalid_value');
  return z.json().parse(parsed.data);
}

export function definitionFor(address: Omit<Address, 'layer'>): Definition {
  const entry = byKey.get(address.key);
  if (!entry) throw new SettingsFailure(404, 'unknown_setting');
  const { setting, layer } = entry;
  if (!setting.scopes.includes(address.scope))
    throw new SettingsFailure(400, 'invalid_scope');
  return {
    address: { ...address, layer },
    lockable: setting.lockable === true,
    highRisk: setting.risk === 'high',
    requirements: setting.requires ?? [],
    validate: (value) => validate(setting, value),
  };
}

type Row = {
  key: string;
  scope: SettingScope;
  value: Value;
  version: number;
  locked: boolean;
  deleted: boolean;
};

export function registryTree(items: ReturnType<typeof registry>['items']) {
  type Group = { group: string; groupLabel: string; keys: string[] };
  const categories = new Map<
    string,
    { label: string; groups: Map<string, Group> }
  >();
  for (const { category, group, groupLabel, sectionLabel, key } of items) {
    let section = categories.get(category);
    if (!section) {
      section = { label: sectionLabel, groups: new Map() };
      categories.set(category, section);
    }
    let subgroup = section.groups.get(group);
    if (!subgroup) {
      subgroup = { group, groupLabel, keys: [] };
      section.groups.set(group, subgroup);
    }
    subgroup.keys.push(key);
  }
  return Array.from(categories, ([category, { label, groups }]) => ({
    category,
    label,
    groups: [...groups.values()],
  }));
}

export function isForced(key: string, environment: AppEnvironment) {
  return byKey.get(key)?.setting.forcedValues?.[environment] !== undefined;
}

export function registry(
  scope: SettingScope,
  rows: readonly Row[],
  environment: AppEnvironment,
  groupKind?: GroupKind,
) {
  const levels = scopes.slice(0, scopes.indexOf(scope) + 1);
  const overrides = new Map(
    rows.map((row) => [`${row.scope}:${row.key}`, row]),
  );
  return {
    items: entries
      .filter(({ setting }) => setting.scopes.includes(scope))
      .map(({ setting, ...entry }) => {
        const candidates = levels
          .map((level) => overrides.get(`${level}:${entry.key}`))
          .filter(
            (row) => row === undefined || setting.scopes.includes(row.scope),
          );
        const own = overrides.get(`${scope}:${entry.key}`);
        const lock = candidates.find((row) => row?.locked && !row.deleted);
        const winner =
          lock ?? candidates.findLast((row) => row && !row.deleted);
        const forced = setting.forcedValues?.[environment];
        const missingRequirements = [...(setting.requires ?? [])];
        const { label, description, apply, risk, recommended, offWarning } =
          setting;
        const effective =
          forced === undefined
            ? resolveSetting(setting, candidates, groupKind)
            : forced;
        return {
          ...entry,
          label,
          description,
          apply,
          risk,
          recommended,
          offWarning,
          default: setting.default,
          scopes: setting.scopes,
          readers: setting.readers,
          lockable: setting.lockable === true,
          canEdit:
            setting.scopes.includes(scope) &&
            (!lock || lock.scope === scope) &&
            forced === undefined,
          missingRequirements,
          version: own?.version ?? 0,
          override:
            own && !own.deleted
              ? { value: own.value, locked: own.locked }
              : { deleted: true },
          effective,
          source:
            forced !== undefined
              ? 'environment'
              : missingRequirements.length
                ? 'requirement'
                : (winner?.scope ?? 'default'),
          lockedBy: forced !== undefined ? 'platform' : (lock?.scope ?? null),
        };
      }),
  };
}

const userEntries = entries.filter(
  ({ setting, layer }) =>
    layer === 'feature' && setting.scopes.includes('user'),
);

export function validatePreferences(values: Record<string, Value>) {
  const allowed = new Map(
    userEntries.map(({ key, setting }) => [key, setting]),
  );
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      const setting = allowed.get(key);
      if (!setting) throw new SettingsFailure(400, 'unknown_setting');
      return [key, validate(setting, value)];
    }),
  );
}

export function preferenceResult(
  row: { version: number; values: Record<string, Value> },
  rows: readonly Row[],
  environment: AppEnvironment,
  groupKind?: GroupKind,
) {
  const own = Object.entries(row.values).map(([key, value]): Row => ({
    key,
    value,
    version: row.version,
    scope: 'user',
    deleted: false,
    locked: false,
  }));
  const items = registry(
    'user',
    [...rows, ...own],
    environment,
    groupKind,
  ).items;
  const userKeys = new Set(userEntries.map(({ key }) => key));
  const userItems = items.filter(({ key }) => userKeys.has(key));
  return {
    ...row,
    effective: Object.fromEntries(
      userItems.map(({ key, effective }) => [key, effective]),
    ),
    lockedBy: Object.fromEntries(
      userItems.flatMap(({ key, lockedBy }) =>
        lockedBy ? [[key, lockedBy]] : [],
      ),
    ),
  };
}
