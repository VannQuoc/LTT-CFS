import { z } from 'zod';

const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const scopeId = z.uuid();
const address = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('platform'), scopeId: z.never().optional() }),
  z.object({ scope: z.literal('school'), scopeId }),
  z.object({ scope: z.literal('group'), scopeId }),
  z.object({ scope: z.literal('user'), scopeId }),
]);

export const settingsUpdate = z.intersection(
  address.and(z.object({ key: z.string(), version })),
  z.union([
    z.object({ deleted: z.literal(true) }),
    z.object({ value: z.json(), locked: z.boolean().optional() }),
  ]),
);

export const settingsChanged = 'settings.value.changed.v1';
export const userPreferenceRow = z.strictObject({
  userId: scopeId,
  version,
  values: z.record(z.string(), z.json()),
});
export const settingsChangedPayload = z.discriminatedUnion('bucket', [
  z.object({ bucket: z.enum(['cfg', 'feat']), row: settingsUpdate }),
  z.object({ bucket: z.literal('uprefs'), userId: scopeId }),
]);
export const settingsMutation = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('set'),
      value: z.json(),
      locked: z.boolean().optional(),
      reason: z.string().trim().min(1).max(1000).optional(),
      confirmed: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('delete'),
      reason: z.string().trim().min(1).max(1000).optional(),
      confirmed: z.boolean().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal('rollback'),
      version,
      reason: z.string().trim().min(1).max(1000).optional(),
      confirmed: z.boolean().optional(),
    })
    .strict(),
]);

export const settingsAddress = address.and(z.object({ key: z.string() }));
export type SettingsAddress = z.output<typeof settingsAddress>;
export type SettingsMutation = z.output<typeof settingsMutation>;
export type SettingsWireUpdate = z.output<typeof settingsUpdate>;
