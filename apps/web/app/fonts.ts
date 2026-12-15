import { Fraunces, Lexend, Nunito, Patrick_Hand } from 'next/font/google';

// next/font tải font lúc build và tự host cùng app: trình duyệt không gọi Google Fonts (Plan 2 §3.2).
// Trình duyệt chỉ tải họ chữ đang áp dụng cho nội dung.
export const lexend = Lexend({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-lexend',
  adjustFontFallback: true,
});
export const nunito = Nunito({
  subsets: ['latin', 'vietnamese'],
  weight: '800',
  display: 'swap',
  preload: false,
  variable: '--font-nunito',
});
export const patrickHand = Patrick_Hand({
  subsets: ['latin', 'vietnamese'],
  weight: '400',
  display: 'swap',
  preload: false,
  variable: '--font-patrick-hand',
});
export const fraunces = Fraunces({
  subsets: ['latin', 'vietnamese'],
  weight: ['600', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-fraunces',
});

export const fontVariables = [lexend, nunito, patrickHand, fraunces]
  .map((font) => font.variable)
  .join(' ');
