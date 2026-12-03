import { expect, it, vi } from 'vitest';
import { PasswordAbuseGate } from '../src/modules/credentials/application/password-abuse-gate.js';
import { PasswordAccounts } from '../src/modules/credentials/application/password-accounts.js';
import { Turnstile } from '../src/modules/credentials/infrastructure/turnstile.js';

const input = {
  email: 'demo@example.test',
  password: 'test-password',
  source: '::ffff:192.0.2.1',
  challengeToken: 'test-token',
};
const passwordPolicy = { minLength: 8, maxBytes: 512 };

function setup() {
  const policy = {
    registrationEnabled: true,
    turnstileEnabled: true,
    accountChallengeFailures: 3,
    sourceChallengeFailures: 5,
    windowSeconds: 30,
    maxDelaySeconds: 8,
  };
  const state = { accountFailures: 0, sourceFailures: 0, retryAfterSeconds: 0 };
  const throttle = {
    read: vi.fn(async () => state),
    increment: vi.fn(async () => {}),
  };
  const challenges = { verify: vi.fn(async () => true) };
  const hasher = {
    hash: vi.fn(async () => 'hash'),
    verify: vi.fn(async () => false),
  };
  const store = {
    create: vi.fn(async () => 'id'),
    find: vi.fn(async () => undefined),
  };
  const gate = new PasswordAbuseGate(throttle, challenges, () => policy);
  return {
    accounts: new PasswordAccounts(store, hasher, gate),
    policy,
    state,
    throttle,
    challenges,
    hasher,
    store,
  };
}

it('chặn trước khi băm nếu thiếu Turnstile hoặc nguồn còn phải chờ', async () => {
  const { accounts, hasher, state, challenges, throttle, store } = setup();
  await expect(
    accounts.register({ ...input, challengeToken: undefined }, passwordPolicy),
  ).resolves.toEqual({ ok: false, code: 'challenge_required' });
  state.accountFailures = 3;
  await expect(
    accounts.verifyLogin(
      { ...input, challengeToken: undefined },
      passwordPolicy,
    ),
  ).resolves.toEqual({ ok: false, code: 'challenge_required' });
  state.retryAfterSeconds = 2;
  await expect(accounts.verifyLogin(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'rate_limited',
    retryAfterSeconds: 2,
  });
  expect(challenges.verify).not.toHaveBeenCalled();
  expect(hasher.hash).not.toHaveBeenCalled();
  expect(hasher.verify).not.toHaveBeenCalled();
  expect(store.find).not.toHaveBeenCalled();
  expect(throttle.read).toHaveBeenCalledWith(
    { email: input.email, source: '192.0.2.1' },
    30,
  );
});

it('cờ Turnstile chỉ bỏ xác minh, vẫn ghi PostgreSQL và áp dụng chờ', async () => {
  const { accounts, policy, state, throttle, challenges } = setup();
  policy.turnstileEnabled = false;
  state.sourceFailures = 5;
  await expect(accounts.verifyLogin(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'invalid_credentials',
  });
  expect(challenges.verify).not.toHaveBeenCalled();
  expect(throttle.increment).toHaveBeenCalledWith(
    { email: input.email, source: '192.0.2.1' },
    policy,
  );
  state.retryAfterSeconds = 1;
  await expect(
    accounts.verifyLogin(input, passwordPolicy),
  ).resolves.toMatchObject({ code: 'rate_limited' });
});

it('từ chối an toàn khi lỗi đọc, ghi PostgreSQL hoặc lỗi Siteverify', async () => {
  const { accounts, throttle, hasher, challenges, policy } = setup();
  throttle.read.mockRejectedValueOnce(new Error('query with private data'));
  await expect(accounts.verifyLogin(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'unavailable',
  });
  expect(hasher.verify).not.toHaveBeenCalled();
  throttle.increment.mockRejectedValueOnce(
    new Error('query with private data'),
  );
  await expect(accounts.verifyLogin(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'unavailable',
  });
  challenges.verify.mockRejectedValueOnce(new Error('private data'));
  await expect(accounts.register(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'unavailable',
  });
  expect(hasher.hash).not.toHaveBeenCalled();
  expect(challenges.verify).toHaveBeenCalledWith(
    'register',
    'test-token',
    '192.0.2.1',
  );
  policy.registrationEnabled = false;
  await expect(accounts.register(input, passwordPolicy)).resolves.toEqual({
    ok: false,
    code: 'registration_disabled',
  });
  expect(challenges.verify).toHaveBeenCalledTimes(1);
});

it('Siteverify kiểm hostname và action, từ chối token quá dài và lỗi HTTP', async () => {
  const request = vi.fn<typeof fetch>();
  const hostname = 'example.test';
  const verifier = new Turnstile(
    { secret: 'test-only', hostname, timeoutMs: () => 500 },
    request,
  );
  request.mockResolvedValueOnce(
    Response.json({ success: true, hostname, action: 'register' }),
  );
  await expect(verifier.verify('register', 'token', '192.0.2.1')).resolves.toBe(
    true,
  );
  expect(request).toHaveBeenCalledWith(
    'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    expect.objectContaining({
      method: 'POST',
      body: new URLSearchParams({
        secret: 'test-only',
        response: 'token',
        remoteip: '192.0.2.1',
      }),
      redirect: 'error',
      signal: expect.any(AbortSignal),
    }),
  );
  request.mockResolvedValueOnce(
    Response.json({ success: true, hostname, action: 'register' }),
  );
  await expect(verifier.verify('login', 'token', '192.0.2.1')).resolves.toBe(
    false,
  );
  request.mockResolvedValueOnce(
    Response.json({ success: true, hostname: 'other.test', action: 'login' }),
  );
  await expect(verifier.verify('login', 'token', '192.0.2.1')).resolves.toBe(
    false,
  );
  await expect(
    verifier.verify('login', 'x'.repeat(2049), '192.0.2.1'),
  ).resolves.toBe(false);
  expect(request).toHaveBeenCalledTimes(3);
  request.mockResolvedValueOnce(new Response(null, { status: 503 }));
  await expect(verifier.verify('login', 'token', '192.0.2.1')).rejects.toThrow(
    'không khả dụng',
  );
});
