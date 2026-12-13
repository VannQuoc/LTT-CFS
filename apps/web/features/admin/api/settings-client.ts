import { z } from 'zod';
import { createGatewayRequest, json, segment } from '@/shared/api/p1-client';

// Schema phía client cho docs/api/settings.md (hợp đồng gốc:
// packages/contracts settings-api.ts). Dùng z.object (không strict) để backend
// thêm trường theo kiểu chỉ thêm (ví dụ nhóm con, nhóm lớn) không làm hỏng client.
const scopeName = z.enum(['platform', 'school', 'group', 'user']);
const override = z
  .union([
    z.object({ deleted: z.literal(true) }),
    z.object({ value: z.json(), locked: z.boolean() }),
    z.null(),
  ])
  .transform((value) => value ?? { deleted: true as const });
export type JsonSchema = {
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  items?: JsonSchema;
  prefixItems?: JsonSchema[];
  minItems?: number;
  maxItems?: number;
  properties?: Record<string, JsonSchema>;
  /** Bản ghi khoá tuỳ ý (z.record): tên khoá và schema của từng giá trị. */
  propertyNames?: JsonSchema;
  additionalProperties?: JsonSchema | boolean;
  required?: string[];
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  /** T16a: bước nhập số, `any` là số thập phân tự do. */
  'x-step'?: number | 'any';
};
const registryItem = z.object({
  key: z.string(),
  section: z.string(),
  sectionLabel: z.string(),
  layer: z.enum(['config', 'feature']),
  label: z.string(),
  description: z.string(),
  schema: z
    .record(z.string(), z.json())
    .transform((value) => value as JsonSchema),
  default: z.json(),
  scopes: z.array(scopeName),
  readers: z.array(z.string()),
  canEdit: z.boolean(),
  apply: z.enum(['live', 'restart']),
  risk: z.enum(['normal', 'high']),
  lockable: z.boolean(),
  // T16a đoán đơn vị theo hậu tố khoá; "không đơn vị" thì không hiện.
  unit: z
    .string()
    .transform((value) => (value === 'không đơn vị' ? undefined : value))
    .optional(),
  recommended: z.json().optional(),
  offWarning: z.string().optional(),
  missingRequirements: z.array(z.string()),
  version: z.int().nonnegative(),
  override,
  effective: z.json(),
  source: z.string(),
  lockedBy: scopeName.nullable(),
  /** T16a: nhóm con và mục do server khai báo; `general` là nhóm chung. */
  group: z
    .string()
    .transform((value) => (value === 'general' ? '' : value))
    .optional(),
  groupLabel: z.string().optional(),
  category: z.string().optional(),
});
const saved = z.object({
  key: z.string(),
  version: z.int().nonnegative(),
  override,
});
const historyItem = z.object({
  layer: z.enum(['config', 'feature']),
  key: z.string(),
  version: z.int().positive(),
  oldValue: z.json(),
  override,
  oldLocked: z.boolean(),
  actorId: z.string(),
  reason: z.string().nullable(),
  requestId: z.string(),
  changedAt: z.iso.datetime({ offset: true }),
});
const status = z.object({
  environment: z.enum(['production', 'staging', 'drill', 'dev']),
  instances: z.array(
    z.object({
      service: z.string(),
      instance: z.string(),
      version: z.string(),
      applied: z.record(z.string(), z.int()),
      providers: z.record(z.string(), z.boolean()),
    }),
  ),
});
const importPreview = z.object({
  jobId: z.string(),
  fileHash: z.string(),
  diff: z.array(
    z.object({
      key: z.string(),
      version: z.int().nonnegative(),
      before: override,
      after: z.object({ value: z.json(), locked: z.boolean() }),
    }),
  ),
});

export type SettingsScope =
  | { kind: 'platform' }
  | { kind: 'school'; id: string }
  | { kind: 'group'; id: string };
export type RegistryItem = z.output<typeof registryItem>;
export type SettingOverride = z.output<typeof override>;
export type HistoryItem = z.output<typeof historyItem>;
export type SettingsStatus = z.output<typeof status>;
export type ImportPreview = z.output<typeof importPreview>;
export type Mutation =
  | { action: 'set'; value: unknown; locked?: boolean }
  | { action: 'delete' }
  | { action: 'rollback'; version: number };
export type Change = { key: string; version: number; mutation: Mutation };
export type HistoryFilter = {
  key?: string;
  section?: string;
  from?: string;
  to?: string;
};

export function scopePath(scope: SettingsScope) {
  return scope.kind === 'platform'
    ? '/admin/settings/platform'
    : '/admin/settings/' + scope.kind + '/' + segment(scope.id);
}

export function createSettingsClient(
  request: typeof fetch,
  accessToken: () => string | undefined,
) {
  const { read, withQuery } = createGatewayRequest(request, accessToken);
  const items = z.object({ items: z.array(saved) });

  function confirmFields(reason: string | undefined) {
    return reason ? { reason, confirmed: true } : {};
  }

  return {
    registry: (scope: SettingsScope, signal?: AbortSignal) =>
      read(scopePath(scope), z.object({ items: z.array(registryItem) }), {
        signal,
      }).then(({ items }) => items),

    /**
     * Ghi nhiều khoá. Cấp hệ thống dùng tuyến ghi lô (một giao dịch, lỗi thì
     * hoàn tác cả lô); cấp trường, nhóm chưa có tuyến lô nên ghi lần lượt và dừng ở
     * khoá lỗi đầu tiên.
     */
    async save(
      scope: SettingsScope,
      changes: readonly Change[],
      reason?: string,
    ) {
      const extra = confirmFields(reason);
      const withReason = changes.map(({ key, version, mutation }) => ({
        key,
        version,
        mutation: { ...mutation, ...extra },
      }));
      if (scope.kind === 'platform')
        return read(
          '/admin/settings/platform/values',
          items,
          json({ changes: withReason }),
        ).then(({ items }) => items);
      const results = [];
      for (const { key, version, mutation } of withReason) {
        const result = await read(
          scopePath(scope) + '/values/' + segment(key),
          saved.omit({ key: true }),
          {
            ...json({ version, mutation }, 'PUT'),
            headers: {
              'content-type': 'application/json',
              'if-match': `"${version}"`,
            },
          },
        );
        results.push({ key, ...result });
      }
      return results;
    },

    history: (
      scope: SettingsScope,
      filter: HistoryFilter,
      cursor?: string,
      signal?: AbortSignal,
    ) =>
      read(
        withQuery(scopePath(scope) + '/history', {
          ...filter,
          cursor,
          limit: '30',
        }),
        z.object({
          items: z.array(historyItem),
          nextCursor: z.string().nullable(),
        }),
        { signal },
      ),

    status: (signal?: AbortSignal) =>
      read('/admin/settings/status', status, { signal }),

    exportYaml: () =>
      read(
        '/admin/settings/platform/export',
        z.object({ yaml: z.string() }),
      ).then(({ yaml }) => yaml),

    importPreview: (scope: SettingsScope, yaml: string) =>
      read(scopePath(scope) + '/import', importPreview, json({ yaml })),

    importConfirm: (scope: SettingsScope, jobId: string, reason?: string) =>
      read(
        scopePath(scope) + '/import/' + segment(jobId) + '/confirm',
        items,
        json({ confirmed: true, ...(reason ? { reason } : {}) }),
      ).then(({ items }) => items),
  };
}

export type SettingsClient = ReturnType<typeof createSettingsClient>;
