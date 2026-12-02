import { stripTypeScriptTypes } from 'node:module';
import tseslint from 'typescript-eslint';

const processEnvRule = [
  'error',
  {
    selector:
      "MemberExpression[object.name='process'][property.name='env'], MemberExpression[object.name='process'][property.value='env']",
    message: 'Đọc biến môi trường qua defineEnv trong env.ts.',
  },
];

export default [
  {
    ignores: [
      '**/dist/**',
      '.local/**',
      '**/.next/**',
      '**/storybook-static/**',
      '**/next-env.d.ts',
    ],
  },
  {
    files: ['packages/**/*.ts', 'services/**/*.ts'],
    processor: {
      meta: { name: 'typescript-strip' },
      preprocess: (source) => [stripTypeScriptTypes(source, { mode: 'strip' })],
      postprocess: ([messages]) => messages,
    },
    rules: {
      'no-debugger': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-restricted-syntax': processEnvRule,
    },
  },
  // Web có TSX nên cần parser thật của typescript-eslint, không dùng bộ tách kiểu ở trên.
  ...tseslint.configs.recommended.map((config) => ({
    ...config,
    files: ['apps/web/**/*.{ts,tsx}'],
  })),
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': processEnvRule,
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['packages/service-kit/src/env.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
];
