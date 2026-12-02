import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { z } from 'zod';
import { defineEnv, EnvError, renderEnvArtifacts } from '../src/index.js';

const env = defineEnv({
  PORT: {
    schema: z.coerce.number().int().min(1).max(65535),
    description: 'Cổng HTTP',
    required: true,
    secret: false,
  },
  LABEL: {
    schema: z.string(),
    description: 'Nhãn phụ',
    required: false,
    secret: false,
  },
  DATABASE_URL: {
    schema: z.string().startsWith('postgresql://'),
    description: 'Địa chỉ PostgreSQL',
    required: true,
    secret: true,
  },
});

test('đọc đúng kiểu, biến tuỳ chọn và file bí mật', () => {
  const directory = mkdtempSync(join('test', 'secret-'));
  try {
    const path = join(directory, 'database');
    writeFileSync(path, 'postgresql://example\r\n');
    expect(
      env.read({
        PORT: '80',
        DATABASE_URL_FILE: path,
        DATABASE_URL: 'ignored',
        OTHER: 'ignored',
      }),
    ).toEqual({ PORT: 80, DATABASE_URL: 'postgresql://example' });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('liệt kê biến thiếu và biến sai, gồm đúng tên hậu tố _FILE', () => {
  expect(() =>
    env.read({ PORT: 'sensitive-value', DATABASE_URL: 'legacy-secret' }),
  ).toThrow(
    /^Biến môi trường không hợp lệ: PORT \(sai kiểu hoặc giá trị\), DATABASE_URL_FILE \(thiếu\)$/,
  );
  expect(() =>
    env.read({ PORT: '', DATABASE_URL_FILE: 'missing-secret-file' }),
  ).toThrow(
    /^Biến môi trường không hợp lệ: PORT \(thiếu\), DATABASE_URL_FILE \(không đọc được file bí mật\)$/,
  );
});

test('không gắn lỗi do schema ném hoặc nội dung file bí mật vào EnvError', () => {
  const parser = defineEnv({
    REQUIRED: {
      schema: z.string().refine((value) => {
        throw new Error(value);
      }),
      description: 'Thử lỗi',
      required: true,
      secret: false,
    },
  });
  expect(() => parser.read({ REQUIRED: 'sensitive-value' })).toThrow(EnvError);
  expect(() => parser.read({ REQUIRED: 'sensitive-value' })).toThrow(
    /^Biến môi trường không hợp lệ: REQUIRED \(sai kiểu hoặc giá trị\)$/,
  );
  const directory = mkdtempSync(join('test', 'secret-'));
  try {
    const path = join(directory, 'database');
    writeFileSync(path, 'sensitive-file-value');
    expect(() => env.read({ PORT: '80', DATABASE_URL_FILE: path })).toThrow(
      /^Biến môi trường không hợp lệ: DATABASE_URL_FILE \(sai kiểu hoặc giá trị\)$/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('sinh danh mục ổn định và dùng placeholder cho file bí mật', () => {
  const artifacts = renderEnvArtifacts({ worker: env.schema, api: env.schema });
  expect(artifacts.envExample).toContain(
    'DATABASE_URL_FILE=/run/secrets/database_url',
  );
  expect(artifacts.envExample.match(/^PORT=/gm)).toHaveLength(1);
  expect(artifacts.envExample).not.toContain('DATABASE_URL=');
  expect(artifacts.envCatalog.indexOf('## api')).toBeLessThan(
    artifacts.envCatalog.indexOf('## worker'),
  );
  expect(artifacts.envCatalog).toContain(
    '`DATABASE_URL_FILE` (bắt buộc, file bí mật)',
  );
  expect(artifacts.envCatalog).toContain('`LABEL` (tuỳ chọn)');
  expect(artifacts.envCatalog).toContain('integer');
});
