import { EnvError } from '@ltt/service-kit';
import { expect, it } from 'vitest';
import { readAuthEnv, readErasureLedgerEnv } from '../src/env.js';
import type { env } from '../src/env.js';

const options = (values: object) => values as ReturnType<typeof env.read>;

it('báo tên biến OIDC còn thiếu, giữ credential ngoài lỗi', () => {
  try {
    readAuthEnv(options({ GOOGLE_CLIENT_ID: 'private-client' }));
    expect.unreachable();
  } catch (error) {
    expect(error).toBeInstanceOf(EnvError);
    expect((error as EnvError).message).toContain('GOOGLE_CLIENT_SECRET_FILE');
    expect((error as EnvError).message).not.toContain('private-client');
  }
});

it('production cần đủ nhật ký xoá và lỗi chỉ liệt kê khoá thiếu', () => {
  expect(() =>
    readErasureLedgerEnv(options({ APP_ENV: 'production' })),
  ).toThrow(EnvError);
  expect(readErasureLedgerEnv(options({ APP_ENV: 'dev' }))).toBeUndefined();
  const ledger = {
    APP_ENV: 'production',
    ERASURE_LEDGER_ENDPOINT: 'https://private.example.test',
    ERASURE_LEDGER_REGION: 'region',
    ERASURE_LEDGER_BUCKET: 'private-bucket',
    ERASURE_LEDGER_KEY_ID: 'private-key',
    ERASURE_LEDGER_APP_KEY: 'private-token',
  };
  expect(readErasureLedgerEnv(options(ledger))).toHaveProperty(
    'bucket',
    'private-bucket',
  );
  try {
    readErasureLedgerEnv(
      options({ ...ledger, ERASURE_LEDGER_APP_KEY: undefined }),
    );
    expect.unreachable();
  } catch (error) {
    expect(error).toBeInstanceOf(EnvError);
    expect((error as Error).message).toContain('ERASURE_LEDGER_APP_KEY_FILE');
    expect((error as Error).message).not.toMatch(/private|https/u);
  }
});
