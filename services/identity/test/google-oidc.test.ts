import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { createGoogleOidc } from '../src/modules/google/infrastructure/google-oidc.js';

const flow = { nonce: 'browser-nonce', verifier: 'code-verifier' };
const claims = {
  iss: 'https://accounts.google.com',
  aud: 'test-client',
  sub: 'test-subject',
  email: 'student@example.test',
  email_verified: true,
  exp: 101,
  iat: 90,
  nonce: flow.nonce,
};
function provider(overrides: Partial<typeof claims> = {}) {
  const request = vi.fn<typeof fetch>(async () =>
    Response.json({ id_token: 'signed-token' }),
  );
  const verifyIdToken = vi.fn(async () => ({ ...claims, ...overrides }));
  const oidc = createGoogleOidc({
    clientId: claims.aud,
    clientSecret: 'test-secret',
    redirectUri: 'https://app.example.test/callback',
    timeoutMs: () => 3000,
    now: () => 100_000,
    request,
    verifyIdToken,
  });
  return { oidc, request, verifyIdToken };
}

it('gửi PKCE S256 cùng state và nonce, gửi verifier khi đổi mã', async () => {
  const { oidc, request, verifyIdToken } = provider();
  const authorization = new URL(oidc.authorize(flow, 'csrf-state'));
  expect(authorization.origin).toBe('https://accounts.google.com');
  expect(authorization.searchParams.get('state')).toBe('csrf-state');
  expect(authorization.searchParams.get('nonce')).toBe(flow.nonce);
  expect(authorization.searchParams.get('code_challenge_method')).toBe('S256');
  expect(authorization.searchParams.get('code_challenge')).toBe(
    createHash('sha256').update(flow.verifier).digest('base64url'),
  );
  expect(authorization.searchParams.has('code_verifier')).toBe(false);
  expect(await oidc.exchange('authorization-code', flow)).toEqual({
    subject: claims.sub,
    email: claims.email,
  });
  const [endpoint, options] = request.mock.calls[0] ?? [];
  expect(endpoint).toBe('https://oauth2.googleapis.com/token');
  expect((options?.body as URLSearchParams).get('code_verifier')).toBe(
    flow.verifier,
  );
  expect(verifyIdToken).toHaveBeenCalledExactlyOnceWith('signed-token');
});

it.each([
  { nonce: 'other-nonce' },
  { aud: 'other-client' },
  { iss: 'https://example.test' },
  { exp: 100 },
  { email_verified: false },
])('từ chối ID token không đáp ứng claim %j', async (overrides) => {
  expect(
    await provider(overrides).oidc.exchange('authorization-code', flow),
  ).toBeUndefined();
});
