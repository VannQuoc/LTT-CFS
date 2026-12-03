import { generateKeyPairSync, sign } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { createGoogleIdTokenVerifier } from '../src/google-id-token.js';

const signer = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = {
  ...signer.publicKey.export({ format: 'jwk' }),
  kid: 'google-key',
  alg: 'RS256',
  use: 'sig',
};
const claims = {
  iss: 'https://accounts.google.com',
  aud: 'test-client',
  sub: 'google-user',
  email: 'student@example.test',
  email_verified: true,
  nonce: 'test-nonce',
  iat: 90,
  exp: 110,
};
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
function signed(overrides: Partial<typeof claims> = {}, alg = 'RS256') {
  const input = `${encode({ alg, kid: jwk.kid, typ: 'JWT' })}.${encode({ ...claims, ...overrides })}`;
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), signer.privateKey).toString('base64url')}`;
}

it('xác minh chữ ký RS256 và dùng lại JWKS còn hạn', async () => {
  const request = vi.fn<typeof fetch>(async () =>
    Response.json({ keys: [jwk] }),
  );
  const verify = createGoogleIdTokenVerifier({
    clientId: claims.aud,
    now: () => 100_000,
    timeoutMs: () => 3000,
    cacheSeconds: () => 300,
    request,
  });
  const valid = signed();
  expect(await verify(valid)).toEqual(claims);
  const [header, , signature] = valid.split('.');
  expect(
    await verify(
      `${header}.${encode({ ...claims, sub: 'tampered' })}.${signature}`,
    ),
  ).toBeUndefined();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    'https://www.googleapis.com/oauth2/v3/certs',
    expect.objectContaining({ redirect: 'error' }),
  );
});

it.each([
  [{ aud: 'different-client' }, 'RS256'],
  [{ iss: 'https://example.test' }, 'RS256'],
  [{ exp: 100 }, 'RS256'],
  [{ iat: 101 }, 'RS256'],
  [{}, 'HS256'],
] as const)(
  'từ chối claim hoặc thuật toán không hợp lệ (%j, %s)',
  async (overrides, algorithm) => {
    const request = vi.fn<typeof fetch>();
    const verify = createGoogleIdTokenVerifier({
      clientId: claims.aud,
      now: () => 100_000,
      timeoutMs: () => 3000,
      cacheSeconds: () => 300,
      request,
    });
    expect(await verify(signed(overrides, algorithm))).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
  },
);
