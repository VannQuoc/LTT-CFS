import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import type { AccessSigner } from '../application/sessions.js';

function encode(value: object) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

export function createAccessSigner({
  privateKeyPem,
  kid,
  issuer,
  audience,
}: {
  privateKeyPem: string;
  kid: string;
  issuer: string;
  audience: string;
}): AccessSigner {
  const key = createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== 'ed25519' || !kid || !issuer || !audience) {
    throw new Error('Cấu hình khóa ký access token không hợp lệ.');
  }

  const header = encode({ alg: 'EdDSA', typ: 'access+jwt', kid });
  return ({ userId, sessionId, now }, expiresInSeconds) => {
    const iat = Math.floor(now.getTime() / 1000);
    const claims = encode({
      iss: issuer,
      aud: audience,
      sub: userId,
      sid: sessionId,
      jti: randomUUID(),
      iat,
      exp: iat + expiresInSeconds,
    });
    const input = `${header}.${claims}`;
    return `${input}.${sign(null, Buffer.from(input), key).toString('base64url')}`;
  };
}
