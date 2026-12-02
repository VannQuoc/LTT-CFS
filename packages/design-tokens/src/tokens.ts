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

/**
 * Nền đặc của thẻ confession và màu chữ đi kèm (Plan 2 §3.1, §4).
 * Plan chỉ định "mỗi màu đã kiểm tra tương phản" nhưng bảng màu gốc nằm trong bản HTML
 * không có trong repo: bộ dưới đây là đề xuất, test bắt buộc chữ đạt AA (≥ 4,5:1),
 * chờ chủ dự án duyệt bằng ảnh chụp trước khi đóng băng design system v1.
 */
export const confessionColors = {
  'cfs-1': {
    bg: { light: '#2350D8', dark: '#1B3A9C' },
    fg: { light: '#FFFFFF', dark: '#F1F4FF' },
  },
  'cfs-2': {
    bg: { light: '#B4235A', dark: '#8A1B45' },
    fg: { light: '#FFFFFF', dark: '#FFF0F5' },
  },
  'cfs-3': {
    bg: { light: '#17694A', dark: '#11523A' },
    fg: { light: '#FFFFFF', dark: '#EEFFF6' },
  },
  'cfs-4': {
    bg: { light: '#F2C14E', dark: '#B8862A' },
    fg: { light: '#2A1D00', dark: '#1A1200' },
  },
  'cfs-5': {
    bg: { light: '#5B3CC4', dark: '#45309A' },
    fg: { light: '#FFFFFF', dark: '#F4F0FF' },
  },
  'cfs-6': {
    bg: { light: '#26262B', dark: '#E9E9EE' },
    fg: { light: '#F7F7F9', dark: '#121214' },
  },
} as const satisfies Record<string, { bg: Pair; fg: Pair }>;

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
