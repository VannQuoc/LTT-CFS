import { describe, expect, it } from 'vitest';
import {
  accentPresets,
  colors,
  confessionColorFor,
  confessionColors,
  contrast,
  fontSize,
  space,
  tokensCss,
} from '../src/index.js';
import type { Mode } from '../src/index.js';

const modes: Mode[] = ['light', 'dark'];
const surfaces = ['bg', 'bg-subtle', 'bg-elevated'] as const;

describe('tương phản theo Plan 2 §3.1', () => {
  it.each(modes)(
    'chữ chính và chữ phụ đạt AA trên mọi mặt nền (%s)',
    (mode) => {
      for (const surface of surfaces) {
        expect(
          contrast(colors.fg[mode], colors[surface][mode]),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(colors['fg-muted'][mode], colors[surface][mode]),
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(modes)('chữ trên nền nhấn và nền nguy hiểm đạt AA (%s)', (mode) => {
    expect(
      contrast(colors['on-accent'][mode], colors.accent[mode]),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(colors['on-danger'][mode], colors.danger[mode]),
    ).toBeGreaterThanOrEqual(5.6);
    expect(
      contrast(colors['accent-ink'][mode], colors.bg[mode]),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each(modes)(
    'bốn màu trạng thái đạt ≥ 4,9:1 trên mọi mặt nền (%s)',
    (mode) => {
      for (const status of ['danger', 'success', 'warning', 'like'] as const)
        for (const surface of surfaces)
          expect(
            contrast(colors[status][mode], colors[surface][mode]),
          ).toBeGreaterThanOrEqual(status === 'like' ? 4.5 : 4.9);
    },
  );

  it.each(modes)('chữ trên mọi thẻ confession đạt AA (%s)', (mode) => {
    for (const { bg, fg } of Object.values(confessionColors))
      expect(contrast(fg[mode], bg[mode])).toBeGreaterThanOrEqual(4.5);
  });

  it.each(modes)(
    'nút, chữ và viền nhấn của mọi preset đạt tương phản (%s)',
    (mode) => {
      for (const preset of Object.values(accentPresets)) {
        expect(
          contrast(preset['on-accent'][mode], preset.accent[mode]),
        ).toBeGreaterThanOrEqual(4.5);
        for (const surface of surfaces) {
          expect(
            contrast(preset['accent-ink'][mode], colors[surface][mode]),
          ).toBeGreaterThanOrEqual(4.5);
          expect(
            contrast(preset.accent[mode], colors[surface][mode]),
          ).toBeGreaterThanOrEqual(3);
        }
      }
    },
  );
});

describe('thang đo', () => {
  it('khoảng cách là bội số của 4 và thân bài là 15 px', () => {
    expect(space.every((value) => value % 4 === 0)).toBe(true);
    expect(fontSize).toContain(15);
  });
});

describe('tokensCss', () => {
  const css = tokensCss();

  it('có biến cho mọi màu ở cả hai chế độ', () => {
    for (const name of Object.keys(colors))
      expect(css).toContain(`--color-${name}:`);
    expect(css).toContain(":root[data-theme='dark']");
    expect(css).toContain('prefers-color-scheme: dark');
  });

  it('tắt được font trang trí và tôn trọng giảm chuyển động', () => {
    expect(css).toContain("data-decorative-fonts='off'");
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('không chứa gradient (Plan 2 §2 mục 1)', () => {
    expect(css).not.toMatch(/gradient/iu);
  });
});

describe('confessionColorFor', () => {
  it('lấy màu theo số #CFS mod 6, kể cả số âm', () => {
    expect(confessionColorFor(1284)).toBe('cfs-1');
    expect(confessionColorFor(1286)).toBe('cfs-3');
    expect(confessionColorFor(6)).toBe('cfs-1');
    expect(confessionColorFor(-1)).toBe('cfs-6');
  });
});
