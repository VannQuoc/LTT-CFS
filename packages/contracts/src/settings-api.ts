import { z } from 'zod';
import { p1Problem } from './p1-wire.js';
import { settingsMutation } from './settings-wire.js';

const id = z.uuid().transform((value) => value.toLowerCase());
const key = z
  .string()
  .max(191)
  .regex(/^[a-z][a-zA-Z0-9]*(?:\.[a-z][a-zA-Z0-9]*)+$/u);
const version = z.int().min(0).max(2147483646);
export const settingsIfMatch = z
  .string()
  .regex(/^"(?:0|[1-9][0-9]{0,9})"$/u)
  .transform((header) => Number(header.slice(1, -1)))
  .pipe(version);
const scope = z.enum(['platform', 'school', 'group', 'user']);
export const settingOverride = z.union([
  z.strictObject({ deleted: z.literal(true) }),
  z.strictObject({ value: z.json(), locked: z.boolean() }),
]);
export const settingSaved = z.strictObject({
  version: z.int().min(0).max(2147483647),
  override: settingOverride,
});
export const settingWrite = z.strictObject({
  version,
  mutation: settingsMutation,
});
const settingBatchWrite = z.strictObject({
  changes: z
    .array(settingWrite.extend({ key }))
    .min(1)
    .max(256)
    .refine(
      (changes) =>
        new Set(changes.map((change) => change.key)).size === changes.length,
    ),
});
const settingBatchSaved = z.strictObject({
  items: z.array(settingSaved.extend({ key })),
});
const importedOverride = z.strictObject({
  value: z.json(),
  locked: z.boolean(),
});
export const settingsImportFile = z.strictObject({
  format: z.literal(1),
  overrides: z.record(key, importedOverride),
  effective: z.record(key, z.json()).optional(),
});
export const settingsImportDiff = z.array(
  z.strictObject({
    key,
    version,
    before: settingOverride,
    after: importedOverride,
  }),
);
const importPreview = z.strictObject({
  jobId: id,
  fileHash: z.string().regex(/^[a-f0-9]{64}$/u),
  diff: settingsImportDiff,
});
const importConfirm = z.strictObject({
  confirmed: z.literal(true),
  reason: z.string().trim().min(1).max(1000).optional(),
});
const cursor = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/u)
  .refine((value) => BigInt(value) <= 9223372036854775807n);
const limit = z.string().regex(/^(?:[1-9][0-9]?|100)$/u);
const historyQuery = z.strictObject({
  cursor: cursor.optional(),
  limit: limit.optional(),
  key: key.optional(),
  section: z
    .string()
    .regex(/^[a-z]+$/u)
    .optional(),
  actorId: id.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});
const historyPage = z.strictObject({
  items: z.array(
    z.strictObject({
      layer: z.enum(['config', 'feature']),
      key,
      version: z.int().positive().max(2147483647),
      oldValue: z.json(),
      override: settingOverride,
      oldLocked: z.boolean(),
      actorId: id,
      reason: z.string().nullable(),
      requestId: id,
      changedAt: z.iso.datetime(),
    }),
  ),
  nextCursor: cursor.nullable(),
});

export const registryItem = z.strictObject({
  key,
  section: z.string(),
  sectionLabel: z.string(),
  category: z.string().optional(),
  group: z.string().optional(),
  groupLabel: z.string().optional(),
  layer: z.enum(['config', 'feature']),
  label: z.string(),
  description: z.string(),
  schema: z.record(z.string(), z.json()),
  default: z.json(),
  scopes: z.array(scope),
  readers: z.array(z.string()),
  canEdit: z.boolean(),
  apply: z.enum(['live', 'restart']),
  risk: z.enum(['normal', 'high']),
  lockable: z.boolean(),
  unit: z.string().optional(),
  recommended: z.json().optional(),
  offWarning: z.string().optional(),
  missingRequirements: z.array(z.string()),
  version: z.int().min(0).max(2147483647),
  override: settingOverride,
  effective: z.json(),
  source: z.union([
    scope,
    z.literal('default'),
    z.literal('environment'),
    z.literal('requirement'),
  ]),
  lockedBy: scope.nullable(),
});
export const settingsRegistryResult = z.strictObject({
  items: z.array(registryItem),
  tree: z
    .array(
      z.strictObject({
        category: z.string(),
        label: z.string(),
        groups: z.array(
          z.strictObject({
            group: z.string(),
            groupLabel: z.string(),
            keys: z.array(key),
          }),
        ),
      }),
    )
    .optional(),
});

const preferenceQuery = z.union([
  z.strictObject({ schoolId: id }),
  z.strictObject({ groupId: id }),
  z.strictObject({}),
]);
export const preferenceValues = z.record(key, z.json());
export const preferences = z.strictObject({
  version: z.int().min(0).max(2147483647),
  values: preferenceValues,
  effective: preferenceValues,
  lockedBy: z.record(key, z.enum(['platform', 'school', 'group'])),
});
export const settingsProblem = p1Problem
  .safeExtend({
    current: z
      .union([
        settingSaved.extend({ key }),
        z.strictObject({
          version: z.int().min(0).max(2147483647),
          values: preferenceValues,
        }),
      ])
      .optional(),
  })
  .refine(
    ({ code, current }) => current === undefined || code === 'p1.conflict',
  );
export const preferenceWrite = z.strictObject({
  version,
  values: preferenceValues,
});

export const serviceStatusEntry = z.strictObject({
  service: z.string().regex(/^[a-z][a-z0-9-]*$/u),
  instance: z.string().regex(/^[a-zA-Z0-9_-]+$/u),
  version: z.string().regex(/^[a-zA-Z0-9._+-]+$/u),
  applied: z.record(key, z.int().positive()),
  providers: z.strictObject({
    email: z.boolean().optional(),
    turnstile: z.boolean().optional(),
    r2: z.boolean().optional(),
    push: z.boolean().optional(),
  }),
});
const status = z.strictObject({
  environment: z.enum(['production', 'staging', 'drill', 'dev']),
  instances: z.array(serviceStatusEntry),
});

const empty = z.strictObject({});
const scopeParams = z.strictObject({ scopeId: id });
const make = <
  const M extends 'GET' | 'PUT' | 'POST',
  const Path extends `/admin/settings/${string}` | '/settings/me/preferences',
  const P extends
    'SYSTEM_ADMIN' | 'MANAGE_SCHOOL_SETTINGS' | 'MANAGE_GROUP' | 'OWN_SESSION',
  Params extends z.ZodType,
  Query extends z.ZodType,
  Body extends z.ZodType,
  Result extends z.ZodType,
>(
  method: M,
  suffix: Path,
  permission: P,
  params: Params,
  query: Query,
  body: Body,
  result: Result,
) =>
  ({
    target: 'settings',
    method,
    permission,
    callers: ['gateway'],
    path: `/internal/v1${suffix}` as const,
    publicPath: `/api${suffix}` as const,
    params,
    query,
    body,
    result,
  }) as const;

const scoped = <
  const S extends 'platform' | 'school/:scopeId' | 'group/:scopeId',
  const P extends 'SYSTEM_ADMIN' | 'MANAGE_SCHOOL_SETTINGS' | 'MANAGE_GROUP',
>(
  suffix: S,
  permission: P,
) => {
  const path = `/admin/settings/${suffix}` as const;
  const params = suffix === 'platform' ? empty : scopeParams;
  return {
    registry: make(
      'GET',
      path,
      permission,
      params,
      empty,
      empty,
      settingsRegistryResult,
    ),
    change: make(
      'PUT',
      `${path}/values/:key`,
      permission,
      suffix === 'platform'
        ? z.strictObject({ key })
        : scopeParams.extend({ key }),
      empty,
      settingWrite,
      settingSaved,
    ),
    importPreview: make(
      'POST',
      `${path}/import`,
      permission,
      params,
      empty,
      z.strictObject({ yaml: z.string().min(1) }),
      importPreview,
    ),
    importConfirm: make(
      'POST',
      `${path}/import/:jobId/confirm`,
      permission,
      suffix === 'platform'
        ? z.strictObject({ jobId: id })
        : scopeParams.extend({ jobId: id }),
      empty,
      importConfirm,
      settingBatchSaved,
    ),
    history: make(
      'GET',
      `${path}/history`,
      permission,
      params,
      historyQuery,
      empty,
      historyPage,
    ),
  };
};

export const settingsRoutes = {
  platform: {
    ...scoped('platform', 'SYSTEM_ADMIN'),
    export: make(
      'GET',
      '/admin/settings/platform/export',
      'SYSTEM_ADMIN',
      empty,
      empty,
      empty,
      z.strictObject({ yaml: z.string() }),
    ),
    batch: make(
      'POST',
      '/admin/settings/platform/values',
      'SYSTEM_ADMIN',
      empty,
      empty,
      settingBatchWrite,
      settingBatchSaved,
    ),
  },
  school: scoped('school/:scopeId', 'MANAGE_SCHOOL_SETTINGS'),
  group: scoped('group/:scopeId', 'MANAGE_GROUP'),
  status: make(
    'GET',
    '/admin/settings/status',
    'SYSTEM_ADMIN',
    empty,
    empty,
    empty,
    status,
  ),
  getPreferences: make(
    'GET',
    '/settings/me/preferences',
    'OWN_SESSION',
    empty,
    preferenceQuery,
    empty,
    preferences,
  ),
  putPreferences: make(
    'PUT',
    '/settings/me/preferences',
    'OWN_SESSION',
    empty,
    preferenceQuery,
    preferenceWrite,
    preferences,
  ),
};

export const settingsHttpRoutes = [
  ...Object.values(settingsRoutes.platform),
  ...Object.values(settingsRoutes.school),
  ...Object.values(settingsRoutes.group),
  settingsRoutes.status,
  settingsRoutes.getPreferences,
  settingsRoutes.putPreferences,
];
