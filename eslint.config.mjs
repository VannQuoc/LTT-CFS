import { stripTypeScriptTypes } from 'node:module';

export default [
  { ignores: ['**/dist/**', '.local/**'] },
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
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.name='process'][property.name='env'], MemberExpression[object.name='process'][property.value='env']",
          message: 'Đọc biến môi trường qua defineEnv trong env.ts.',
        },
      ],
    },
  },
  {
    files: ['packages/service-kit/src/env.ts'],
    rules: { 'no-restricted-syntax': 'off' },
  },
];
