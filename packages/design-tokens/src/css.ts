import {
  accentPresets,
  colors,
  confessionColors,
  fontSize,
  displayFontSize,
  fonts,
  layout,
  lineHeight,
  motion,
  radius,
  shadow,
  space,
  textSizeScales,
} from './tokens.js';
import type { Mode } from './tokens.js';

function modeVariables(mode: Mode): string[] {
  const lines: string[] = [];
  for (const [name, pair] of Object.entries(colors))
    lines.push(`--color-${name}: ${pair[mode]};`);
  for (const [id, preset] of Object.entries(accentPresets))
    for (const [name, pair] of Object.entries(preset))
      lines.push(`--preset-${id}-${name}: ${pair[mode]};`);
  for (const [name, { bg, fg }] of Object.entries(confessionColors)) {
    lines.push(`--color-${name}: ${bg[mode]};`);
    lines.push(`--color-${name}-fg: ${fg[mode]};`);
  }
  for (const [name, pair] of Object.entries(shadow))
    lines.push(`--shadow-${name}: ${pair[mode]};`);
  return lines;
}

function staticVariables(): string[] {
  const lines: string[] = [];
  space.forEach((value) => lines.push(`--space-${value}: ${value}px;`));
  for (const [name, value] of Object.entries(radius))
    lines.push(`--radius-${name}: ${value};`);
  [...fontSize, ...displayFontSize].forEach((value) =>
    lines.push(`--text-${value}: ${value / 16}rem;`),
  );
  for (const [name, value] of Object.entries(lineHeight))
    lines.push(`--leading-${name}: ${value};`);
  for (const [name, value] of Object.entries(fonts))
    lines.push(`--font-${name}: ${value};`);
  for (const [name, value] of Object.entries(motion))
    lines.push(`--duration-${name}: ${value};`);
  for (const [name, value] of Object.entries(layout))
    lines.push(`--layout-${name}: ${value}px;`);
  return lines;
}

const indent = (lines: string[]) => lines.map((line) => `  ${line}`).join('\n');

/**
 * CSS variables cho cả hai chế độ. Mặc định theo hệ điều hành; `data-theme` trên <html>
 * ghi đè khi người dùng chọn tay. Font hiển thị tắt được bằng `data-decorative-fonts="off"`
 * (tính năng `display.decorativeFonts`, Plan 2 §3.2).
 */
export function tokensCss(): string {
  const light = indent(modeVariables('light'));
  const dark = indent(modeVariables('dark'));
  return [
    '/* Sinh tự động từ packages/design-tokens/src/tokens.ts. Không sửa tay. */',
    `:root {\n${indent(staticVariables())}\n${light}\n  color-scheme: light;\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme='light']) {\n  ${dark.replaceAll('\n', '\n  ')}\n    color-scheme: dark;\n  }\n}`,
    `:root[data-theme='dark'] {\n${dark}\n  color-scheme: dark;\n}`,
    ...Object.entries(accentPresets).map(([id, preset]) => {
      const declarations = Object.keys(preset).map(
        (name) => `--color-${name}: var(--preset-${id}-${name});`,
      );
      return `:root[data-accent='${id}'] {\n${indent(declarations)}\n}\n[data-accent-swatch='${id}'] {\n  --appearance-swatch: var(--preset-${id}-accent);\n}`;
    }),
    ...Object.entries(textSizeScales).map(
      ([size, scale]) =>
        `:root[data-text-size='${size}'] {\n  --text-scale: ${scale};\n}`,
    ),
    `:root[data-decorative-fonts='off'] {\n  --font-feature: var(--font-heading);\n  --font-rounded: var(--font-body);\n  --font-hand: var(--font-body);\n}`,
    `@media (prefers-reduced-motion: reduce) {\n  :root {\n    --duration-fast: 0ms;\n    --duration-base: 0ms;\n  }\n}`,
    '',
  ].join('\n\n');
}
