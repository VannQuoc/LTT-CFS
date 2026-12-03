import { accentPresets, textSizeScales } from '@ltt/design-tokens';
import type { AccentId } from '@ltt/design-tokens';

export const modeLabels = {
  light: 'Sáng',
  dark: 'Tối',
  system: 'Theo hệ thống',
} as const;
export const fontLabels = {
  lexend: 'Lexend',
  system: 'Font hệ thống',
  nunito: 'Nunito',
  'patrick-hand': 'Patrick Hand',
  fraunces: 'Fraunces',
} as const;
export const sizeLabels = { sm: 'Nhỏ', md: 'Vừa', lg: 'Lớn' } as const;
export const accentLabels: Record<AccentId, string> = {
  'uniform-blue': 'Xanh đồng phục',
  'chalk-green': 'Xanh bảng',
  'lagoon-teal': 'Xanh ngọc',
  'ink-purple': 'Mực tím',
  'courtyard-amber': 'Nắng sân trường',
  'letter-rose': 'Hồng thư tay',
};

export type Appearance = {
  mode: keyof typeof modeLabels;
  accent: AccentId;
  font: keyof typeof fontLabels;
  textSize: keyof typeof textSizeScales;
};

export const defaultAppearance: Appearance = {
  mode: 'light',
  accent: 'uniform-blue',
  font: 'lexend',
  textSize: 'md',
};

function choice<Choices extends object>(
  options: Choices,
  value: unknown,
  fallback: keyof Choices,
) {
  return typeof value === 'string' && Object.hasOwn(options, value)
    ? (value as keyof Choices)
    : fallback;
}

export function normalizeAppearance(value: unknown): Appearance {
  if (typeof value !== 'object' || value === null) return defaultAppearance;
  const { mode, accent, font, textSize } = value as Partial<
    Record<keyof Appearance, unknown>
  >;
  return {
    mode: choice(modeLabels, mode, defaultAppearance.mode),
    accent: choice(accentPresets, accent, defaultAppearance.accent),
    font: choice(fontLabels, font, defaultAppearance.font),
    textSize: choice(textSizeScales, textSize, defaultAppearance.textSize),
  };
}

export function appearanceAttributes(value: Appearance) {
  return {
    'data-theme': value.mode,
    'data-accent': value.accent,
    'data-font': value.font,
    'data-text-size': value.textSize,
  };
}
