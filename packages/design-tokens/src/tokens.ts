// Nguồn sự thật duy nhất cho design token (Plan 2 §3). Component không dùng mã màu trực tiếp.
// Đổi giá trị ở đây phải qua PR có ảnh chụp trước/sau (Plan 2 §15 bước 5).

export type Mode = 'light' | 'dark';
type Pair = Readonly<Record<Mode, string>>;

/** Màu ngữ nghĩa, đúng bảng Plan 2 §3.1 (thương hiệu "Xanh đồng phục"). */
export const colors = {
  bg: { light: '#FFFFFF', dark: '#101012' },
  'bg-subtle': { light: '#F4F4F6', dark: '#1A1A1D' },
  'bg-elevated': { light: '#FFFFFF', dark: '#1F1F23' },
  fg: { light: '#121214', dark: '#F1F1F3' },
  'fg-muted': { light: '#686873', dark: '#9B9BA5' },
  border: { light: '#E4E4E8', dark: '#2B2B30' },
  accent: { light: '#2350D8', dark: '#7EA2FF' },
  'accent-ink': { light: '#1F47C2', dark: '#9BB7FF' },
  'on-accent': { light: '#FFFFFF', dark: '#061336' },
  like: { light: '#C8235E', dark: '#FF6B9E' },
  danger: { light: '#C42B2B', dark: '#FF7B72' },
  'on-danger': { light: '#FFFFFF', dark: '#1A0505' },
  success: { light: '#18794A', dark: '#46C97F' },
  warning: { light: '#8F5A00', dark: '#F0B341' },
} as const satisfies Record<string, Pair>;

type AccentPreset = { accent: Pair; 'accent-ink': Pair; 'on-accent': Pair };

export const accentPresets = {
  'uniform-blue': {
    accent: colors.accent,
    'accent-ink': colors['accent-ink'],
    'on-accent': colors['on-accent'],
  },
  'chalk-green': {
    accent: { light: '#17633E', dark: '#75D6A0' },
    'accent-ink': { light: '#145D39', dark: '#98E4B7' },
    'on-accent': { light: '#FFFFFF', dark: '#0A2617' },
  },
  'lagoon-teal': {
    accent: { light: '#08656A', dark: '#76D6DB' },
    'accent-ink': { light: '#045B60', dark: '#9BE5E9' },
    'on-accent': { light: '#FFFFFF', dark: '#072629' },
  },
  'ink-purple': {
    accent: { light: '#6340AF', dark: '#BEA4F8' },
    'accent-ink': { light: '#573397', dark: '#D2BEFF' },
    'on-accent': { light: '#FFFFFF', dark: '#21103D' },
  },
  'courtyard-amber': {
    accent: { light: '#805100', dark: '#F3BD65' },
    'accent-ink': { light: '#6E4500', dark: '#FFCD83' },
    'on-accent': { light: '#FFFFFF', dark: '#302000' },
  },
  'letter-rose': {
    accent: { light: '#A42D56', dark: '#F692B6' },
    'accent-ink': { light: '#8E254C', dark: '#FFB0CD' },
    'on-accent': { light: '#FFFFFF', dark: '#321122' },
  },
} as const satisfies Record<string, AccentPreset>;

export type AccentId = keyof typeof accentPresets;
export const textSizeScales = { sm: 0.9, md: 1, lg: 1.125 } as const;

/**
 * Nền đặc của thẻ confession và màu chữ đi kèm (Plan 2 §3.1, §4), lấy đúng bảng
 * "nhiều màu" trong bản HTML đã chốt ngày 02/12/2026 (design/brand-explorer.html trong
 * thư viện dự án). Test bắt buộc chữ đạt AA (≥ 4,5:1).
 */
export const confessionColors = {
  'cfs-1': {
    bg: { light: '#FFE3D3', dark: '#3A2117' },
    fg: { light: '#4A1D0A', dark: '#FFD9C7' },
  },
  'cfs-2': {
    bg: { light: '#E1ECFF', dark: '#17253F' },
    fg: { light: '#0F2550', dark: '#D6E4FF' },
  },
  'cfs-3': {
    bg: { light: '#E2F4E6', dark: '#15301F' },
    fg: { light: '#0E3B1E', dark: '#CFEFD8' },
  },
  'cfs-4': {
    bg: { light: '#EEE4FF', dark: '#2A1D42' },
    fg: { light: '#2E1460', dark: '#E7DAFF' },
  },
  'cfs-5': {
    bg: { light: '#FFF0C2', dark: '#3A3014' },
    fg: { light: '#4A3500', dark: '#FFEDB3' },
  },
  'cfs-6': {
    bg: { light: '#FFE0EA', dark: '#3D1A28' },
    fg: { light: '#5A0F2A', dark: '#FFD3E1' },
  },
} as const satisfies Record<string, { bg: Pair; fg: Pair }>;

export type ConfessionColor = keyof typeof confessionColors;

/** Màu thẻ theo số #CFS: (số mod 6) + 1, cùng quy tắc với bản HTML (Plan 2 §4.1). */
export function confessionColorFor(cfsNumber: number): ConfessionColor {
  const index = ((Math.trunc(cfsNumber) % 6) + 6) % 6;
  return `cfs-${index + 1}` as ConfessionColor;
}

/** Thang khoảng cách 4 px (Plan 2 §3.4). */
export const space = [4, 8, 12, 16, 20, 24, 32, 40, 48] as const;

/** Bo góc (Plan 2 §3.4). */
export const radius = {
  sm: '6px',
  md: '10px',
  card: '12px',
  lg: '16px',
  full: '9999px',
} as const;

/** Thang cỡ chữ; thân bài 15 px (Plan 2 §3.2). Cỡ lớn chỉ cho font hiển thị. */
export const fontSize = [12, 13, 15, 17, 20, 24, 28] as const;
export const displayFontSize = [32, 40, 48] as const;
export const lineHeight = { body: 1.5, heading: 1.3 } as const;
export const fontWeight = [400, 500, 600, 700] as const;

/** Bộ font theo vai trò (Plan 2 §3.2, chốt 02/12/2026). */
export const fonts = {
  heading: '"Lexend", "Lexend Fallback", system-ui, sans-serif',
  body: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif',
  rounded: 'ui-rounded, "Nunito", system-ui, sans-serif',
  hand: '"Patrick Hand", system-ui, sans-serif',
  feature: '"Fraunces", "Lexend", serif',
} as const;

/** Chuyển động (Plan 2 §3.5). */
export const motion = { fast: '120ms', base: '200ms' } as const;

/** Bóng chỉ cho lớp nổi, 2 mức (Plan 2 §2 mục 3, §3.4). */
export const shadow = {
  1: {
    light: '0 4px 12px rgb(18 18 20 / 0.10)',
    dark: '0 4px 12px rgb(0 0 0 / 0.45)',
  },
  2: {
    light: '0 12px 32px rgb(18 18 20 / 0.16)',
    dark: '0 12px 32px rgb(0 0 0 / 0.60)',
  },
} as const satisfies Record<string, Pair>;

/** Điểm ngắt và bố cục (Plan 2 §3.7). */
export const breakpoints = { sm: 640, md: 1024, lg: 1280 } as const;
export const layout = {
  railCollapsed: 72,
  railExpanded: 240,
  content: 600,
  aside: 320,
} as const;

/** Kích thước icon Phosphor (Plan 2 §3.3). */
export const iconSize = { nav: 24, control: 20, meta: 16 } as const;
