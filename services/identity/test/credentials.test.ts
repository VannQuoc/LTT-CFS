import { expect, it, vi } from 'vitest';
import { PasswordAccounts } from '../src/modules/credentials/application/password-accounts.js';
import type { PasswordGate } from '../src/modules/credentials/application/ports.js';
import { Argon2Passwords } from '../src/modules/credentials/infrastructure/argon2-passwords.js';

const credentials = {
  email: '  Demo@Example.test ',
  password: 'mật-khẩu-dùng-thử',
  displayName: 'Tên hiển thị',
  source: 'test-source',
};
const policy = { minLength: 8, maxBytes: 512 };

it('chuyển lựa chọn khối/lớp vào kho tạo tài khoản, không cấp tư cách lớp ở Identity', async () => {
  const { accounts, store } = fixture();
  expect(
    await accounts.register(
      { ...credentials, schoolName: 'Trường', grade: 10, className: '10A1' },
      policy,
    ),
  ).toEqual({ ok: true, userId: 'test-user' });
  expect(store.create).toHaveBeenCalledWith(
    'demo@example.test',
    expect.any(String),
    'Tên hiển thị',
    {
      schoolName: 'Trường',
      grade: 10,
      className: '10A1',
      classId: undefined,
    },
  );
});

function fixture() {
  const users = new Map<string, string>();
  const store = {
    create: vi.fn(async (email: string, passwordHash: string) => {
      if (users.has(email)) return undefined;
      users.set(email, passwordHash);
      return 'test-user';
    }),
    find: vi.fn(async (email: string) => {
      const passwordHash = users.get(email);
      return passwordHash === undefined
        ? undefined
        : { userId: 'test-user', credentialVersion: 1, passwordHash };
    }),
  };
  const gate = {
    check: vi.fn<PasswordGate['check']>().mockResolvedValue({ ok: true }),
    recordFailure: vi.fn<PasswordGate['recordFailure']>().mockResolvedValue(),
  };
  const argon = new Argon2Passwords({
    maxConcurrent: 1,
    maxQueued: 1,
    retryAfterSeconds: 2,
  });
  return {
    accounts: new PasswordAccounts(store, argon, gate),
    argon,
    store,
    gate,
  };
}

it('chuẩn hóa email, chỉ lưu bản băm Argon2id và xác minh mật khẩu', async () => {
  const { accounts, store } = fixture();
  await expect(accounts.register(credentials, policy)).resolves.toEqual({
    ok: true,
    userId: 'test-user',
  });
  expect(store.create).toHaveBeenCalledWith(
    'demo@example.test',
    expect.stringMatching(/^\$argon2id\$v=19\$m=65536,/),
    'Tên hiển thị',
  );
  await expect(accounts.verifyLogin(credentials, policy)).resolves.toEqual({
    ok: true,
    userId: 'test-user',
    credentialVersion: 1,
  });
});

it('dùng chi phí Argon2 hiện hành để băm và đọc lại bản băm cũ', async () => {
  let timeCost = 3;
  const argon = new Argon2Passwords(
    { maxConcurrent: 1, maxQueued: 1, retryAfterSeconds: 2 },
    () => ({ memoryKiB: 65536, timeCost, parallelism: 4 }),
  );
  const old = await argon.hash(credentials.password);
  timeCost = 4;
  await expect(argon.hash(credentials.password)).resolves.toContain(
    'm=65536,t=4,p=4',
  );
  await expect(argon.verify(old, credentials.password)).resolves.toBe(true);
});

it('xác minh email lạ và mật khẩu sai qua cùng hàng đợi và cùng mã lỗi', async () => {
  const { accounts, argon, gate } = fixture();
  const verify = vi.spyOn(argon, 'verify');
  await accounts.register(credentials, policy);
  const bad = { ok: false, code: 'invalid_credentials' };
  await expect(
    accounts.verifyLogin(
      { ...credentials, email: 'other@example.test' },
      policy,
    ),
  ).resolves.toEqual(bad);
  await expect(
    accounts.verifyLogin({ ...credentials, password: 'sai mật khẩu' }, policy),
  ).resolves.toEqual(bad);
  expect(verify).toHaveBeenCalledTimes(2);
  expect(verify).toHaveBeenNthCalledWith(1, undefined, credentials.password);
  expect(gate.recordFailure.mock.calls).toEqual([
    [{ email: 'other@example.test', source: credentials.source }],
    [{ email: 'demo@example.test', source: credentials.source }],
  ]);
});

it('từ chối dữ liệu không hợp lệ và yêu cầu bị chặn trước khi băm', async () => {
  const { accounts, argon, gate, store } = fixture();
  const hash = vi.spyOn(argon, 'hash');
  await expect(
    accounts.register({ ...credentials, password: 'é'.repeat(257) }, policy),
  ).resolves.toEqual({ ok: false, code: 'invalid_registration' });
  await expect(
    accounts.register({ ...credentials, password: 'ngắn' }, policy),
  ).resolves.toEqual({ ok: false, code: 'invalid_registration' });
  expect(gate.check).not.toHaveBeenCalled();
  gate.check.mockResolvedValueOnce({
    ok: false,
    code: 'registration_disabled',
  });
  await expect(accounts.register(credentials, policy)).resolves.toEqual({
    ok: false,
    code: 'registration_disabled',
  });
  expect(hash).not.toHaveBeenCalled();
  expect(store.create).not.toHaveBeenCalled();
});

it('từ chối an toàn khi đọc, ghi bộ đếm hoặc lưu DB lỗi', async () => {
  const { accounts, argon, gate, store } = fixture();
  const verify = vi.spyOn(argon, 'verify');
  const error = new Error(`tham số adapter: ${credentials.email}`);
  const unavailable = { ok: false, code: 'unavailable' };
  gate.check.mockRejectedValueOnce(error);
  await expect(accounts.verifyLogin(credentials, policy)).resolves.toEqual(
    unavailable,
  );
  expect(verify).not.toHaveBeenCalled();
  gate.recordFailure.mockRejectedValueOnce(error);
  await expect(accounts.verifyLogin(credentials, policy)).resolves.toEqual(
    unavailable,
  );
  store.create.mockRejectedValueOnce(error);
  await expect(accounts.register(credentials, policy)).resolves.toEqual(
    unavailable,
  );
});

it('dùng chung trần cho băm và xác minh rồi giải phóng suất khi lỗi', async () => {
  const { accounts, argon } = fixture();
  const running = argon.hash(credentials.password);
  const failed = argon.verify('invalid-hash', credentials.password);
  const work = [
    expect(running).resolves.toMatch(/^\$argon2id\$/),
    expect(failed).rejects.toBeInstanceOf(Error),
    expect(accounts.register(credentials, policy)).resolves.toEqual({
      ok: false,
      code: 'hash_busy',
      retryAfterSeconds: 2,
    }),
  ];
  await Promise.all(work);
  await expect(argon.hash(credentials.password)).resolves.toMatch(
    /^\$argon2id\$/,
  );
});
