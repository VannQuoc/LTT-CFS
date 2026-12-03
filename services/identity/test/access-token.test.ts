import { generateKeyPairSync, verify } from 'node:crypto';
import { expect, it } from 'vitest';
import { createAccessSigner } from '../src/modules/sessions/infrastructure/access-token.js';

it('ký JWT access EdDSA với đúng kid, phiên, đối tượng nhận và hạn', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const sign = createAccessSigner({
    privateKeyPem: privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString(),
    kid: 'access-key',
    issuer: 'identity',
    audience: 'ltt',
  });
  const now = new Date('2026-01-01T00:00:00.900Z');
  const grant = {
    userId: 'user',
    sessionId: 'session',
    now,
    expiresAt: new Date(+now + 600_000),
  };
  const jwt = sign(grant, 600);
  expect(sign(grant, 600) === jwt).toBe(false);
  const [header = '', claims = '', signature = ''] = jwt.split('.');
  expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({
    alg: 'EdDSA',
    typ: 'access+jwt',
    kid: 'access-key',
  });
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({
    iss: 'identity',
    aud: 'ltt',
    sub: 'user',
    sid: 'session',
    jti: expect.any(String),
    iat: 1767225600,
    exp: 1767226200,
  });
  expect(
    verify(
      null,
      Buffer.from(`${header}.${claims}`),
      publicKey,
      Buffer.from(signature, 'base64url'),
    ),
  ).toBe(true);
});
