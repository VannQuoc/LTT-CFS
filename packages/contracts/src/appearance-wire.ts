import { z } from 'zod';

export const appearanceId = z
  .string()
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);

export const appearance = z.strictObject({
  mode: z.enum(['light', 'dark', 'system']),
  accent: appearanceId,
  font: appearanceId,
  textSize: z.enum(['sm', 'md', 'lg']),
});

export type Appearance = z.infer<typeof appearance>;
export const appearancePreferences = z.strictObject({ appearance });

export const defaultAppearance = Object.freeze({
  mode: 'light',
  accent: 'uniform-blue',
  font: 'lexend',
  textSize: 'md',
} as const satisfies Appearance);
