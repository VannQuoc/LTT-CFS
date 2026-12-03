import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../redesign.css', import.meta.url), 'utf8');

describe('Splash khởi động', () => {
  it('mặc định bỏ viên splash khỏi bố cục', () => {
    expect(css).toMatch(
      /\.launch-splash\s*\{\s*display:\s*var\(--launch-splash-display,\s*none\);/u,
    );
  });

  it('chỉ hiện trong một lượt hiệu ứng khi cho phép chuyển động', () => {
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{\s*\.launch-splash-timing\s*\{[^}]*animation:\s*launch-splash[^;]+;\s*animation-fill-mode:\s*none;/u,
    );
    expect(css.match(/--launch-splash-display:\s*flex;/gu)).toHaveLength(2);
  });
});
